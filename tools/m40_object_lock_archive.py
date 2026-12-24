#!/usr/bin/env python3
"""M40 offsite WORM archive and independent ciphertext verification (S3 Object Lock).

The input is already AES-256-GCM encrypted by m40_encrypt_backup_artifact.py.
A separately authenticated M40 catalogue provides expected SHA256, byte count,
cell/facility/backup IDs and retention policy; these are never taken from the
untrusted S3 object or self-declared encrypted envelope. The archival workload
uses a write-only, scoped IAM role; the verifier uses an independent read-only
role and must independently record evidence. No cloud keys or PHI are logged.
"""
from __future__ import annotations

import argparse
import base64
import datetime as dt
import hashlib
import json
import os
import re
import sys
import uuid
from pathlib import Path
from urllib.parse import urlparse

from tools.m40_verify_backup_artifact import verify as verify_local
from tools.m40_encrypt_backup_artifact import MAGIC, MAX_HEADER_BYTES, Rejected, regular_fd

MAX_SINGLE_UPLOAD = 5 * 1024**3  # AWS S3 PutObject hard limit; multipart is separate gated work
CHUNK = 1024 * 1024
SHA = re.compile(r"[0-9a-f]{64}\Z")
VERSION = re.compile(r"[A-Za-z0-9+/_=.!~*'()-]{1,256}\Z")
BUCKET = re.compile(r"(?=.{3,63}\Z)[a-z0-9][a-z0-9.-]*[a-z0-9]\Z")
UTC = dt.timezone.utc


def require_uuid(raw: str) -> str:
    try:
        parsed = uuid.UUID(raw)
        if parsed.int == 0 or str(parsed) != raw.lower():
            raise ValueError()
        return str(parsed)
    except (ValueError, TypeError, AttributeError) as exc:
        raise Rejected("invalid_archive_scope") from exc


def require_digest(raw: str) -> str:
    if not isinstance(raw, str) or not SHA.fullmatch(raw):
        raise Rejected("invalid_catalogue_digest")
    return raw


def check_bucket(bucket: str):
    if not isinstance(bucket, str) or not BUCKET.fullmatch(bucket) or ".." in bucket:
        raise Rejected("invalid_bucket")
    if re.fullmatch(r"\d+\.\d+\.\d+\.\d+", bucket):
        raise Rejected("invalid_bucket")


def version_id(version: str) -> str:
    if not isinstance(version, str) or not VERSION.fullmatch(version) or version == "null":
        raise Rejected("missing_immutable_version_id")
    return version


def metadata(cell: str, facility: str, backup: str, digest: str, size: int) -> dict[str, str]:
    if isinstance(size, bool) or not isinstance(size, int) or size <= 0 or size > MAX_SINGLE_UPLOAD:
        raise Rejected("invalid_catalogue_size")
    return {
        "cell": require_uuid(cell),
        "facility": require_uuid(facility),
        "backup": require_uuid(backup),
        "sha256": require_digest(digest),
        "size": str(size),
        "envelope": "medicuria-m40-aead-v1",
    }


def archive_key(identity: dict[str, str]) -> str:
    return ("medicuria/m40/v1/" + identity["cell"] + "/" + identity["facility"]
            + "/" + identity["backup"] + "/" + identity["sha256"] + ".aead")


def time_utc(value: object) -> dt.datetime:
    if not isinstance(value, dt.datetime) or value.tzinfo is None:
        raise Rejected("missing_lock_retention")
    return value.astimezone(UTC)


def check_object_lock(client, bucket: str) -> None:
    """Actual remote bucket settings must be enforced; caller claims do not suffice."""
    try:
        versioning = client.get_bucket_versioning(Bucket=bucket)
        lock = client.get_object_lock_configuration(Bucket=bucket)["ObjectLockConfiguration"]
    except Exception as exc:
        raise Rejected("immutable_bucket_unavailable") from exc
    if versioning.get("Status") != "Enabled" or lock.get("ObjectLockEnabled") != "Enabled":
        raise Rejected("bucket_not_immutable")


# Refuses to archive a file that is not encrypted, or that belongs to another hospital or backup.
def check_cipher_file(source: Path, expected: dict[str, str]) -> None:
    verdict = verify_local(source, expected["sha256"], int(expected["size"]))
    if verdict.get("verified") is not True:
        raise Rejected("catalogue_ciphertext_mismatch")
    with regular_fd(source) as f:
        if f.read(len(MAGIC)) != MAGIC:
            raise Rejected("not_m40_encrypted_artifact")
        raw = f.read(4)
        if len(raw) != 4:
            raise Rejected("not_m40_encrypted_artifact")
        length = int.from_bytes(raw, "big")
        if length <= 0 or length > MAX_HEADER_BYTES:
            raise Rejected("not_m40_encrypted_artifact")
        try:
            header = json.loads(f.read(length))
        except (ValueError, UnicodeError) as exc:
            raise Rejected("not_m40_encrypted_artifact") from exc
    if not isinstance(header, dict) or header.get("version") != 1 or \
       header.get("algorithm") != "AES-256-GCM" or \
       header.get("cellId") != expected["cell"] or \
       header.get("facilityId") != expected["facility"] or \
       header.get("backupId") != expected["backup"]:
        raise Rejected("envelope_scope_mismatch")


def check_locked_version(client, bucket: str, key: str, version: str,
                         expected: dict[str, str], min_retention: dt.datetime) -> dt.datetime:
    try:
        # HeadObject returns Object Lock metadata for an exact version when the
        # independently provisioned verifier principal has retention-read rights.
        # This avoids relying on provider-specific GetObjectRetention fallbacks.
        head = client.head_object(Bucket=bucket, Key=key, VersionId=version)
    except Exception as exc:
        raise Rejected("object_version_unavailable") from exc
    if version_id(head.get("VersionId")) != version or head.get("ContentLength") != int(expected["size"]) or \
       head.get("Metadata") != expected:
        raise Rejected("object_metadata_mismatch")
    until = time_utc(head.get("ObjectLockRetainUntilDate"))
    if head.get("ObjectLockMode") != "COMPLIANCE" or until < min_retention:
        raise Rejected("object_retention_insufficient")
    return until


# Stores the encrypted backup with a lock against deletion, for 30 days to 10 years.
def upload_locked(client, bucket: str, source: Path, cell: str, facility: str, backup: str,
                  digest: str, size: int, days: int, now: dt.datetime) -> dict[str, object]:
    check_bucket(bucket)
    if isinstance(days, bool) or not isinstance(days, int) or not 30 <= days <= 3650:
        raise Rejected("invalid_retention_policy")
    when = time_utc(now)
    identity = metadata(cell, facility, backup, digest, size)
    check_cipher_file(source, identity)
    check_object_lock(client, bucket)
    key = archive_key(identity)
    until = when + dt.timedelta(days=days)
    try:
        with regular_fd(source) as payload:
            out = client.put_object(
                Bucket=bucket, Key=key, Body=payload, ContentLength=size,
                ContentType="application/octet-stream", Metadata=identity,
                ChecksumAlgorithm="SHA256",
                ChecksumSHA256=base64.b64encode(bytes.fromhex(digest)).decode("ascii"),
                ObjectLockMode="COMPLIANCE", ObjectLockRetainUntilDate=until,
                IfNoneMatch="*",
            )
    except Exception as exc:
        raise Rejected("immutable_archive_upload_denied") from exc
    version = version_id(out.get("VersionId"))
    # Producer is intentionally write-only for object versions: no HeadObject
    # or GetObject permissions. The requested retention date is NOT remote
    # retention evidence; only the separate read-only verifier can prove it.
    return {"archived": True, "objectKey": key, "versionId": version,
            "ciphertextSha256": digest, "ciphertextSize": size,
            "requestedRetainUntil": until.isoformat(),
            "status": "ARCHIVED_UNVERIFIED"}


# Reads the stored version back and proves its content and its lock. Needs its own credentials, not those of the upload.
def verify_locked_version(client, bucket: str, version: str,
                          cell: str, facility: str, backup: str, digest: str, size: int,
                          min_retention: dt.datetime) -> dict[str, object]:
    check_bucket(bucket)
    version = version_id(version)
    identity = metadata(cell, facility, backup, digest, size)
    earliest = time_utc(min_retention)
    check_object_lock(client, bucket)
    key = archive_key(identity)
    until = check_locked_version(client, bucket, key, version, identity, earliest)
    observed = hashlib.sha256()
    total = 0
    try:
        response = client.get_object(Bucket=bucket, Key=key, VersionId=version)
        body = response["Body"]
        try:
            if response.get("VersionId") != version or response.get("ContentLength") != size:
                raise Rejected("ciphertext_size_or_version_mismatch")
            while chunk := body.read(CHUNK):
                total += len(chunk)
                if total > size:
                    raise Rejected("ciphertext_size_or_version_mismatch")
                observed.update(chunk)
        finally:
            body.close()
    except Rejected:
        raise
    except Exception as exc:
        raise Rejected("ciphertext_read_unavailable") from exc
    if total != size or observed.hexdigest() != digest:
        raise Rejected("ciphertext_integrity_failed")
    return {"verified": True, "proof": "remote_ciphertext_digest_and_version_lock",
            "versionId": version, "ciphertextSha256": digest,
            "ciphertextSize": size, "retainUntil": until.isoformat(),
            "clinicalRestoreAccepted": False}


def s3_client(endpoint: str | None, expected_host: str | None):
    """Use workload default credential chain; never accept client-provided credentials."""
    if endpoint:
        parsed = urlparse(endpoint)
        if parsed.scheme != "https" or not parsed.hostname or parsed.username or \
           parsed.password or parsed.path not in ("", "/") or parsed.query or parsed.fragment or \
           parsed.port == 0 or not expected_host or parsed.hostname != expected_host:
            raise Rejected("untrusted_archive_endpoint")
    try:
        import boto3
        from botocore.config import Config
        return boto3.session.Session().client(
            "s3", endpoint_url=endpoint,
            config=Config(signature_version="s3v4", retries={"max_attempts": 2, "mode": "standard"}),
        )
    except Exception as exc:
        raise Rejected("archive_client_unavailable") from exc


def main() -> int:
    p = argparse.ArgumentParser(description="M40 S3 COMPLIANCE Object Lock archive and separate verifier")
    p.add_argument("action", choices=("upload", "verify"))
    p.add_argument("--bucket", required=True)
    p.add_argument("--cell-id", required=True)
    p.add_argument("--facility-id", required=True)
    p.add_argument("--backup-id", required=True)
    p.add_argument("--ciphertext-sha256", required=True)
    p.add_argument("--ciphertext-size", required=True, type=int)
    p.add_argument("--source", type=Path)
    p.add_argument("--retention-days", type=int)
    p.add_argument("--version-id")
    p.add_argument("--min-retain-until")
    p.add_argument("--endpoint-url")
    p.add_argument("--expected-endpoint-host")
    args = p.parse_args()
    try:
        if args.action == "upload":
            if args.source is None or args.retention_days is None or \
               args.version_id is not None or args.min_retain_until is not None:
                raise Rejected("invalid_upload_arguments")
        elif args.version_id is None or args.min_retain_until is None or \
             args.source is not None or args.retention_days is not None:
            raise Rejected("invalid_verify_arguments")
        client = s3_client(args.endpoint_url, args.expected_endpoint_host)
        if args.action == "upload":
            verdict = upload_locked(
                client, args.bucket, args.source, args.cell_id, args.facility_id,
                args.backup_id, args.ciphertext_sha256, args.ciphertext_size,
                args.retention_days, dt.datetime.now(tz=UTC),
            )
        else:
            try:
                when = dt.datetime.fromisoformat(args.min_retain_until.replace("Z", "+00:00"))
            except ValueError as exc:
                raise Rejected("invalid_catalogue_retention") from exc
            verdict = verify_locked_version(
                client, args.bucket, args.version_id, args.cell_id, args.facility_id,
                args.backup_id, args.ciphertext_sha256, args.ciphertext_size, when,
            )
        print(json.dumps(verdict, sort_keys=True, separators=(",", ":")))
        return 0
    except (Rejected, ValueError, OSError):
        print(json.dumps({"verified": False, "reason": "immutable_archive_operation_rejected"},
                         sort_keys=True, separators=(",", ":")))
        return 2


if __name__ == "__main__":
    sys.exit(main())
