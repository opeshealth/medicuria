#!/usr/bin/env python3
"""M40 per-backup AWS KMS AES256 data-key issuance and independently gated recovery.

Uses the real KMS GenerateDataKey / Decrypt API via a preconfigured boto3
workload identity (no access keys on the CLI). A NEW key is issued for each
backup. The opaque sealed data-key receipt is stored in an authenticated M40
catalogue; the raw key must be used in an isolated local encryption process
and securely removed afterwards. This does not create KMS policies or keys.
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import re
import sys
import uuid
from pathlib import Path

from tools.m40_encrypt_backup_artifact import (
    Rejected, regular_fd, output_temp, promote,
)

ARN = re.compile(
    r"arn:(?:aws|aws-us-gov|aws-cn):kms:[a-z]{2}(?:-[a-z]+)+-\d:\d{12}:key/"
    r"[0-9a-fA-F-]{36}\Z"
)
B64 = re.compile(r"[A-Za-z0-9+/=]{16,16384}\Z")


def validate_key_arn(raw: str) -> str:
    if not isinstance(raw, str) or not ARN.fullmatch(raw):
        raise Rejected("invalid_kms_key_arn")
    return raw


def valid_uuid(raw: str) -> str:
    try:
        obj = uuid.UUID(raw)
        if obj.int == 0 or str(obj) != raw.lower():
            raise ValueError
        return str(obj)
    except (ValueError, TypeError, AttributeError) as exc:
        raise Rejected("invalid_kms_backup_scope") from exc


def encryption_context(cell: str, facility: str, backup: str) -> dict[str, str]:
    return {
        "medicuria:purpose": "M40_BACKUP_DEK_V1",
        "medicuria:cell_id": valid_uuid(cell),
        "medicuria:facility_id": valid_uuid(facility),
        "medicuria:backup_id": valid_uuid(backup),
    }


def receipt_bytes(key_id: str, context: dict[str, str], ciphertext: bytes) -> bytes:
    if not ciphertext or len(ciphertext) > 8192:
        raise Rejected("invalid_sealed_key")
    doc = {
        "version": 1, "algorithm": "AWS_KMS_AES256_GDK",
        "keyArn": key_id, "encryptionContext": context,
        "sealedDataKeyBase64": base64.b64encode(ciphertext).decode("ascii"),
    }
    result = (json.dumps(doc, sort_keys=True, separators=(",", ":")) + "\n").encode("utf-8")
    if len(result) > 12000:
        raise Rejected("invalid_sealed_key")
    return result


# Reads a sealed key receipt and refuses one made for another key, hospital or backup.
def trusted_receipt(path: Path, key_id: str, context: dict[str, str]) -> bytes:
    with regular_fd(path) as source:
        payload = source.read(12001)
    if len(payload) > 12000:
        raise Rejected("invalid_kms_receipt")
    try:
        doc = json.loads(payload)
    except (ValueError, UnicodeError) as exc:
        raise Rejected("invalid_kms_receipt") from exc
    if not isinstance(doc, dict) or set(doc) != {
        "version", "algorithm", "keyArn", "encryptionContext", "sealedDataKeyBase64"
    } or doc["version"] != 1 or doc["algorithm"] != "AWS_KMS_AES256_GDK" or \
        doc["keyArn"] != key_id or doc["encryptionContext"] != context or \
        not isinstance(doc["sealedDataKeyBase64"], str) or \
        not B64.fullmatch(doc["sealedDataKeyBase64"]):
        raise Rejected("kms_receipt_scope_mismatch")
    try:
        sealed = base64.b64decode(doc["sealedDataKeyBase64"], validate=True)
    except (ValueError, base64.binascii.Error) as exc:
        raise Rejected("invalid_kms_receipt") from exc
    if not sealed or len(sealed) > 8192:
        raise Rejected("invalid_kms_receipt")
    # Do not accept noncanonical aliases or extra whitespace in the sealed receipt.
    if receipt_bytes(key_id, context, sealed) != payload:
        raise Rejected("invalid_kms_receipt")
    return sealed


def write_restricted(destination: Path, payload: bytes | bytearray) -> None:
    """Exclusive atomic no-clobber local file promotion, 0600, no symlink target."""
    fd, tmp = output_temp(destination)
    try:
        with os.fdopen(fd, "wb") as out:
            out.write(payload)
            out.flush()
            os.fsync(out.fileno())
        promote(tmp, destination)
    finally:
        tmp.unlink(missing_ok=True)


def key_ready(key: object) -> bytearray:
    if not isinstance(key, bytes) or len(key) != 32:
        raise Rejected("kms_invalid_plaintext_key")
    return bytearray(key)


def kms_client():
    try:
        import boto3
        from botocore.config import Config
        # The AWS default workload credential chain must provide a role with
        # only the precise key/grant actions needed by THIS one operation.
        return boto3.session.Session().client(
            "kms", config=Config(retries={"max_attempts": 2, "mode": "standard"}),
        )
    except Exception as exc:
        raise Rejected("kms_client_unavailable") from exc


def generate_key(client, key_arn: str, cell: str, facility: str, backup: str,
                 receipt_output: Path, key_output: Path) -> dict[str, object]:
    arn = validate_key_arn(key_arn)
    context = encryption_context(cell, facility, backup)
    if receipt_output == key_output or receipt_output.exists() or key_output.exists() or \
        receipt_output.is_symlink() or key_output.is_symlink():
        raise Rejected("kms_output_already_exists")
    try:
        response = client.generate_data_key(KeyId=arn, KeySpec="AES_256",
                                            EncryptionContext=context)
    except Exception as exc:
        raise Rejected("kms_generate_data_key_denied") from exc
    if response.get("KeyId") != arn:
        raise Rejected("kms_key_authority_mismatch")
    key = key_ready(response.get("Plaintext"))
    try:
        blob = response.get("CiphertextBlob")
        if not isinstance(blob, bytes):
            raise Rejected("invalid_sealed_key")
        # Publish the ciphertext-only receipt first. If the worker fails
        # before publishing the plaintext key, the key can be reconstituted
        # only by independently permitted KMS Decrypt.
        write_restricted(receipt_output, receipt_bytes(arn, context, blob))
        write_restricted(key_output, key)
        return {
            "dataKeyReady": True, "sealedReceiptReady": True,
            "keyRef": arn, "rawKeyBytes": 32,
            "productionKmsAuthorizationVerified": False,
        }
    finally:
        key[:] = b"\0" * len(key)


# Gets the backup key back from the key service with its receipt. It never overwrites a file.
def recover_key(client, key_arn: str, cell: str, facility: str, backup: str,
                receipt_input: Path, key_output: Path) -> dict[str, object]:
    arn = validate_key_arn(key_arn)
    context = encryption_context(cell, facility, backup)
    if receipt_input == key_output or key_output.exists() or key_output.is_symlink():
        raise Rejected("kms_output_already_exists")
    sealed = trusted_receipt(receipt_input, arn, context)
    try:
        response = client.decrypt(
            KeyId=arn, CiphertextBlob=sealed, EncryptionContext=context,
        )
    except Exception as exc:
        raise Rejected("kms_decrypt_denied") from exc
    if response.get("KeyId") != arn:
        raise Rejected("kms_key_authority_mismatch")
    key = key_ready(response.get("Plaintext"))
    try:
        write_restricted(key_output, key)
        return {
            "dataKeyRecovered": True, "keyRef": arn, "rawKeyBytes": 32,
            "clinicalRestoreAccepted": False,
        }
    finally:
        key[:] = b"\0" * len(key)


def main() -> int:
    p = argparse.ArgumentParser(description="M40 AES256 KMS DEK issuance and recovery")
    p.add_argument("action", choices=("generate", "recover"))
    p.add_argument("--key-arn", required=True)
    p.add_argument("--cell-id", required=True)
    p.add_argument("--facility-id", required=True)
    p.add_argument("--backup-id", required=True)
    p.add_argument("--receipt-file", required=True, type=Path)
    p.add_argument("--key-file", required=True, type=Path)
    a = p.parse_args()
    try:
        client = kms_client()
        if a.action == "generate":
            result = generate_key(client, a.key_arn, a.cell_id, a.facility_id,
                                  a.backup_id, a.receipt_file, a.key_file)
        else:
            result = recover_key(client, a.key_arn, a.cell_id, a.facility_id,
                                 a.backup_id, a.receipt_file, a.key_file)
        print(json.dumps(result, sort_keys=True, separators=(",", ":")))
        return 0
    except (Rejected, ValueError, OSError):
        print(json.dumps({"verified": False, "reason": "kms_key_operation_rejected"},
                         sort_keys=True, separators=(",", ":")))
        return 2


if __name__ == "__main__":
    sys.exit(main())
