#!/usr/bin/env python3
"""Medicuria M40: bounded streaming AES-256-GCM backup envelope.

Independent KMS/workload agent supplies a unique 32-byte data-encryption key
as an absolute, protected, regular file. This program does NOT fetch KMS keys,
claim object-store immutability, verify catalogue authority, or declare a
hospital backup verified. The decryptor requires independently authenticated
catalogue values and promotes plaintext only after authentication succeeds.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import stat
import struct
import sys
import tempfile
import uuid
from pathlib import Path
from typing import BinaryIO

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

MAGIC = b"MEDICURIA-M40-AEAD-V1\n"
MAX_HEADER_BYTES = 2048
CHUNK_BYTES = 1024 * 1024
MAX_BACKUP_BYTES = 16 * 1024**3  # larger PG backups need individually keyed parts
DIGEST_RE = re.compile(r"[0-9a-f]{64}\Z")
KEY_REF_RE = re.compile(r"[A-Za-z0-9._:/-]{1,128}\Z")


class Rejected(Exception):
    """Stable, secret-free operational error code."""


def regular_fd(path: Path) -> BinaryIO:
    if not path.is_absolute() or not hasattr(os, "O_NOFOLLOW"):
        raise Rejected("trusted_absolute_path_required")
    flags = os.O_RDONLY | os.O_NOFOLLOW | getattr(os, "O_CLOEXEC", 0)
    try:
        fd = os.open(path, flags)
    except OSError as exc:
        raise Rejected("source_unavailable") from exc
    try:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode):
            raise Rejected("source_not_regular")
        return os.fdopen(fd, "rb", closefd=True)
    except Exception:
        os.close(fd)
        raise


def key_file(path: Path) -> bytearray:
    with regular_fd(path) as source:
        raw = bytearray(source.read(33))
    if len(raw) != 32:
        raw[:] = b"\x00" * len(raw)
        raise Rejected("invalid_key_length")
    return raw


def backup_scope(cell: str, facility: str, backup: str, key_ref: str) -> dict[str, str]:
    try:
        values = {
            "cellId": str(uuid.UUID(cell)),
            "facilityId": str(uuid.UUID(facility)),
            "backupId": str(uuid.UUID(backup)),
            "keyRef": key_ref,
        }
    except (ValueError, AttributeError) as exc:
        raise Rejected("invalid_backup_scope") from exc
    if not KEY_REF_RE.fullmatch(key_ref):
        raise Rejected("invalid_backup_key_reference")
    if any(uuid.UUID(values[k]).int == 0 for k in ("cellId", "facilityId", "backupId")):
        raise Rejected("invalid_backup_scope")
    return values


def output_temp(path: Path) -> tuple[int, Path]:
    if not path.is_absolute() or not path.parent.is_dir():
        raise Rejected("trusted_output_directory_required")
    if path.exists() or path.is_symlink():
        raise Rejected("output_already_exists")
    fd, name = tempfile.mkstemp(prefix=".m40-staging-", dir=path.parent)
    os.fchmod(fd, 0o600)
    return fd, Path(name)


def promote(temp: Path, target: Path) -> None:
    # Hard-link creation is atomic and cannot overwrite an existing output.
    # The file and directory must be on the same trusted filesystem.
    try:
        os.link(temp, target, follow_symlinks=False)
        dirfd = os.open(target.parent, os.O_RDONLY | getattr(os, "O_DIRECTORY", 0))
        try:
            os.fsync(dirfd)
        finally:
            os.close(dirfd)
    except FileExistsError as exc:
        raise Rejected("output_already_exists") from exc


def scan_plaintext(source: BinaryIO) -> tuple[int, str, tuple[int, int, int, int, int]]:
    before = os.fstat(source.fileno())
    digest = hashlib.sha256()
    size = 0
    while chunk := source.read(CHUNK_BYTES):
        size += len(chunk)
        if size > MAX_BACKUP_BYTES:
            raise Rejected("backup_exceeds_gcm_limit")
        digest.update(chunk)
    after = os.fstat(source.fileno())
    before_sig = (before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns, before.st_ctime_ns)
    after_sig = (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns)
    if size <= 0 or size != after.st_size or before_sig != after_sig:
        raise Rejected("backup_source_unstable")
    source.seek(0)
    return size, digest.hexdigest(), before_sig


def encrypt(
    source_path: Path, output_path: Path, key_path: Path,
    cell: str, facility: str, backup: str, key_ref: str,
) -> dict[str, object]:
    scope = backup_scope(cell, facility, backup, key_ref)
    key = key_file(key_path)
    temp: Path | None = None
    try:
        with regular_fd(source_path) as source:
            size, digest, before = scan_plaintext(source)
            nonce = os.urandom(12)
            header = {
                **scope, "version": 1, "algorithm": "AES-256-GCM",
                "plaintextSize": size, "plaintextSha256": digest,
                "nonce": nonce.hex(),
            }
            header_bytes = json.dumps(header, sort_keys=True, separators=(",", ":")).encode("utf-8")
            if len(header_bytes) > MAX_HEADER_BYTES:
                raise Rejected("envelope_header_too_large")
            aad = MAGIC + struct.pack(">I", len(header_bytes)) + header_bytes
            fd, temp = output_temp(output_path)
            with os.fdopen(fd, "wb") as dest:
                cipher = Cipher(algorithms.AES(bytes(key)), modes.GCM(nonce)).encryptor()
                cipher.authenticate_additional_data(aad)
                dest.write(aad)
                total, observed = 0, hashlib.sha256()
                while chunk := source.read(CHUNK_BYTES):
                    total += len(chunk)
                    if total > size:
                        raise Rejected("backup_source_unstable")
                    observed.update(chunk)
                    dest.write(cipher.update(chunk))
                dest.write(cipher.finalize())
                dest.write(cipher.tag)
                if total != size or observed.hexdigest() != digest:
                    raise Rejected("backup_source_unstable")
                after = os.fstat(source.fileno())
                if (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns) != before:
                    raise Rejected("backup_source_unstable")
                dest.flush()
                os.fsync(dest.fileno())
            promote(temp, output_path)
        return {
            "encrypted": True, "algorithm": "AES-256-GCM",
            "plaintextSize": size, "plaintextSha256": digest,
            "ciphertextSize": output_path.stat().st_size,
        }
    finally:
        key[:] = b"\x00" * len(key)
        if temp is not None:
            temp.unlink(missing_ok=True)


def decrypt(
    source_path: Path, output_path: Path, key_path: Path,
    cell: str, facility: str, backup: str, key_ref: str,
    expected_sha256: str, expected_size: int,
) -> dict[str, object]:
    scope = backup_scope(cell, facility, backup, key_ref)
    if not DIGEST_RE.fullmatch(expected_sha256) or not 0 < expected_size <= MAX_BACKUP_BYTES:
        raise Rejected("invalid_catalogue_expectation")
    key = key_file(key_path)
    temp: Path | None = None
    try:
        with regular_fd(source_path) as source:
            magic = source.read(len(MAGIC))
            length_bytes = source.read(4)
            if magic != MAGIC or len(length_bytes) != 4:
                raise Rejected("invalid_envelope")
            length = struct.unpack(">I", length_bytes)[0]
            if length <= 0 or length > MAX_HEADER_BYTES:
                raise Rejected("invalid_envelope")
            header_bytes = source.read(length)
            if len(header_bytes) != length:
                raise Rejected("invalid_envelope")
            try:
                header = json.loads(header_bytes)
            except (ValueError, UnicodeDecodeError) as exc:
                raise Rejected("invalid_envelope") from exc
            required = {*scope, "version", "algorithm", "plaintextSize", "plaintextSha256", "nonce"}
            if not isinstance(header, dict) or set(header) != required or header.get("version") != 1 or \
               header.get("algorithm") != "AES-256-GCM" or \
               any(header.get(k) != v for k, v in scope.items()) or \
               type(header.get("plaintextSize")) is not int or header["plaintextSize"] != expected_size or \
               header.get("plaintextSha256") != expected_sha256:
                raise Rejected("catalogue_envelope_mismatch")
            if not isinstance(header.get("nonce"), str) or not re.fullmatch(r"[0-9a-f]{24}", header["nonce"]):
                raise Rejected("invalid_envelope")
            expected_canonical = json.dumps(header, sort_keys=True, separators=(",", ":")).encode("utf-8")
            if expected_canonical != header_bytes:
                raise Rejected("invalid_envelope")
            nonce = bytes.fromhex(header["nonce"])
            source_size = os.fstat(source.fileno()).st_size
            remaining = source_size - len(MAGIC) - 4 - length
            if remaining < 17 or remaining != expected_size + 16:
                raise Rejected("invalid_envelope_size")
            aad = MAGIC + length_bytes + header_bytes
            fd, temp = output_temp(output_path)
            with os.fdopen(fd, "wb") as dest:
                decryptor = Cipher(algorithms.AES(bytes(key)), modes.GCM(nonce)).decryptor()
                decryptor.authenticate_additional_data(aad)
                total, digest = 0, hashlib.sha256()
                ciphertext_left = remaining - 16
                while ciphertext_left:
                    chunk = source.read(min(CHUNK_BYTES, ciphertext_left))
                    if not chunk:
                        raise Rejected("truncated_envelope")
                    ciphertext_left -= len(chunk)
                    plaintext = decryptor.update(chunk)
                    total += len(plaintext)
                    if total > expected_size:
                        raise Rejected("catalogue_envelope_mismatch")
                    digest.update(plaintext)
                    dest.write(plaintext)
                tag = source.read(16)
                if len(tag) != 16 or source.read(1):
                    raise Rejected("truncated_envelope")
                try:
                    last = decryptor.finalize_with_tag(tag)
                except (InvalidTag, ValueError) as exc:
                    raise Rejected("envelope_authentication_failed") from exc
                total += len(last)
                digest.update(last)
                dest.write(last)
                if total != expected_size or digest.hexdigest() != expected_sha256:
                    raise Rejected("catalogue_envelope_mismatch")
                dest.flush()
                os.fsync(dest.fileno())
            promote(temp, output_path)
        return {"restored": True, "plaintextSize": total, "plaintextSha256": digest.hexdigest()}
    finally:
        key[:] = b"\x00" * len(key)
        if temp is not None:
            temp.unlink(missing_ok=True)


# Decrypting needs the fingerprint and size from the catalogue, so that a changed or exchanged file is refused.
def main() -> int:
    parser = argparse.ArgumentParser(description="M40 authenticated backup envelope (not KMS or offsite storage)")
    parser.add_argument("action", choices=["encrypt", "decrypt"])
    parser.add_argument("--source", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--key-file", required=True, type=Path)
    parser.add_argument("--cell-id", required=True)
    parser.add_argument("--facility-id", required=True)
    parser.add_argument("--backup-id", required=True)
    parser.add_argument("--key-ref", required=True)
    parser.add_argument("--expected-sha256")
    parser.add_argument("--expected-size", type=int)
    args = parser.parse_args()
    try:
        if args.action == "encrypt":
            if args.expected_sha256 is not None or args.expected_size is not None:
                raise Rejected("unexpected_catalogue_fields")
            verdict = encrypt(args.source, args.output, args.key_file, args.cell_id, args.facility_id,
                              args.backup_id, args.key_ref)
        else:
            if args.expected_sha256 is None or args.expected_size is None:
                raise Rejected("catalogue_expectation_required")
            verdict = decrypt(args.source, args.output, args.key_file, args.cell_id, args.facility_id,
                              args.backup_id, args.key_ref, args.expected_sha256, args.expected_size)
        print(json.dumps(verdict, sort_keys=True, separators=(",", ":")))
        return 0
    except (Rejected, OSError, ValueError) as exc:
        code = str(exc) if isinstance(exc, Rejected) else "backup_envelope_unavailable"
        print(json.dumps({"verified": False, "reason": code}, sort_keys=True, separators=(",", ":")))
        return 2


if __name__ == "__main__":
    sys.exit(main())
