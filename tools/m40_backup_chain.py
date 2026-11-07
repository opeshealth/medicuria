#!/usr/bin/env python3
"""M40 bounded KMS -> AES256-GCM -> immutable S3 -> verified restore orchestration.

The producer and independent verifier are separate workload processes and
principals. Caller-supplied expected identifiers, checksums, version and
retention MUST come from the separately authenticated, maker-checked M40
backup catalogue, never from untrusted S3 metadata or the envelope header.

This component does not supply real cloud identities, hospital backup policy,
physical PostgreSQL WAL continuity, key governance or clinical DR signoff.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import os
import tempfile
from pathlib import Path

from tools.m40_encrypt_backup_artifact import (
    Rejected, decrypt, encrypt, output_temp, promote,
)
from tools.m40_kms_data_key import generate_key, recover_key
from tools.m40_object_lock_archive import (
    archive_key, metadata, upload_locked, verify_locked_version,
)

CHUNK = 1024 * 1024


def _private_workspace(path: Path) -> tempfile.TemporaryDirectory[str]:
    if not path.is_absolute() or not path.is_dir() or path.is_symlink():
        raise Rejected("trusted_workspace_required")
    # An independently provisioned isolated worker mount is expected. Never
    # put raw DEKs on an unrestricted multi-user or web-accessible filesystem.
    return tempfile.TemporaryDirectory(prefix=".m40-pipeline-", dir=path)


def _digest(path: Path) -> tuple[str, int]:
    h = hashlib.sha256()
    count = 0
    with path.open("rb") as stream:
        while data := stream.read(CHUNK):
            count += len(data)
            h.update(data)
    return h.hexdigest(), count


def archive_with_kms(
    *,
    kms_producer,
    object_producer,
    source: Path,
    workspace: Path,
    sealed_receipt_out: Path,
    bucket: str,
    key_arn: str,
    cell: str,
    facility: str,
    backup: str,
    retention_days: int,
    now: dt.datetime,
) -> dict[str, object]:
    """One backup ID -> one fresh KMS key, encrypted archive, unverified upload.

    The separately protected KMS receipt must subsequently be captured by
    the authoritative catalogue. The producer cannot attest to its own upload.
    """
    if not sealed_receipt_out.is_absolute() or sealed_receipt_out.exists() or \
       sealed_receipt_out.is_symlink():
        raise Rejected("trusted_new_receipt_required")
    with _private_workspace(workspace) as temp:
        root = Path(temp)
        raw_key = root / "raw-key"
        ciphertext = root / "cipher.aead"
        generate_key(kms_producer, key_arn, cell, facility, backup, sealed_receipt_out, raw_key)
        plain = encrypt(source, ciphertext, raw_key, cell, facility, backup, key_arn)
        cipher_sha, cipher_size = _digest(ciphertext)
        upload = upload_locked(
            object_producer, bucket, ciphertext, cell, facility, backup,
            cipher_sha, cipher_size, retention_days, now,
        )
        if upload.get("status") != "ARCHIVED_UNVERIFIED":
            raise Rejected("archive_proof_state_invalid")
        return {
            "status": "ARCHIVED_UNVERIFIED",
            "keyRef": key_arn,
            "backupId": backup,
            "cellId": cell,
            "facilityId": facility,
            "plaintextSha256": plain["plaintextSha256"],
            "plaintextSize": plain["plaintextSize"],
            "ciphertextSha256": cipher_sha,
            "ciphertextSize": cipher_size,
            "objectKey": upload["objectKey"],
            "versionId": upload["versionId"],
            "requestedRetainUntil": upload["requestedRetainUntil"],
            "clinicalRestoreAccepted": False,
        }


def _download_exact_ciphertext(
    client, bucket: str, key: str, version: str,
    expected_size: int, expected_sha256: str, destination: Path,
) -> None:
    """A second independently hashed read of the same retained S3 version."""
    fd, temporary = output_temp(destination)
    try:
        with os.fdopen(fd, "wb") as out:
            try:
                response = client.get_object(Bucket=bucket, Key=key, VersionId=version)
            except Exception as exc:
                raise Rejected("backup_ciphertext_download_unavailable") from exc
            stream = response["Body"]
            try:
                if response.get("VersionId") != version or \
                   response.get("ContentLength") != expected_size:
                    raise Rejected("backup_ciphertext_version_mismatch")
                total = 0
                sha = hashlib.sha256()
                while chunk := stream.read(CHUNK):
                    total += len(chunk)
                    if total > expected_size:
                        raise Rejected("backup_ciphertext_size_mismatch")
                    out.write(chunk)
                    sha.update(chunk)
                if total != expected_size or sha.hexdigest() != expected_sha256:
                    raise Rejected("backup_ciphertext_digest_mismatch")
                out.flush()
                os.fsync(out.fileno())
            finally:
                stream.close()
        promote(temporary, destination)
    finally:
        temporary.unlink(missing_ok=True)


def verify_and_restore_with_kms(
    *,
    object_verifier,
    kms_restorer,
    workspace: Path,
    sealed_receipt_in: Path,
    restored_output: Path,
    bucket: str,
    key_arn: str,
    cell: str,
    facility: str,
    backup: str,
    version_id: str,
    ciphertext_sha256: str,
    ciphertext_size: int,
    plaintext_sha256: str,
    plaintext_size: int,
    min_retention: dt.datetime,
) -> dict[str, object]:
    """Independent immutable-version readback BEFORE invoking KMS Decrypt.

    Requires separate IAM principals and a catalogue-approved receipt. All
    restored data goes into a caller-provisioned quarantine destination.
    """
    if not restored_output.is_absolute() or restored_output.exists() or \
       restored_output.is_symlink():
        raise Rejected("trusted_new_restore_output_required")
    # Independent object verification must pass before KMS is even requested.
    remote = verify_locked_version(
        object_verifier, bucket, version_id, cell, facility, backup,
        ciphertext_sha256, ciphertext_size, min_retention,
    )
    if remote.get("verified") is not True or remote.get("clinicalRestoreAccepted") is not False:
        raise Rejected("independent_archive_proof_missing")
    identity = metadata(cell, facility, backup, ciphertext_sha256, ciphertext_size)
    object_key = archive_key(identity)
    with _private_workspace(workspace) as temp:
        root = Path(temp)
        downloaded = root / "verified-cipher.aead"
        raw_key = root / "recovered-raw-key"
        _download_exact_ciphertext(
            object_verifier, bucket, object_key, version_id,
            ciphertext_size, ciphertext_sha256, downloaded,
        )
        recovered = recover_key(kms_restorer, key_arn, cell, facility, backup,
                                sealed_receipt_in, raw_key)
        if recovered.get("dataKeyRecovered") is not True:
            raise Rejected("independent_kms_recovery_missing")
        plain = decrypt(
            downloaded, restored_output, raw_key, cell, facility, backup,
            key_arn, plaintext_sha256, plaintext_size,
        )
        if plain.get("restored") is not True:
            raise Rejected("authenticated_restore_missing")
    return {
        "restored": True,
        "plaintextSha256": plain["plaintextSha256"],
        "plaintextSize": plain["plaintextSize"],
        "ciphertextSha256": ciphertext_sha256,
        "versionId": version_id,
        "clinicalRestoreAccepted": False,
        "proof": "remote_immutable_version+full_cipher_digest+kms_dek+gcm_tag+plaintext_digest",
    }
