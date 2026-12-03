"""M40 actual AWS KMS SDK envelope issuance/decrypt against disposable Moto KMS.

Exercises AWS API calls and real AES256-GCM with synthetic ciphertext;
does not prove a live provider, IAM separation, hardware HSM or hospital restore.
"""
import hashlib
import json
import os
from pathlib import Path
import stat
import tempfile
import unittest
import uuid

import boto3
from moto import mock_aws

from tools.m40_encrypt_backup_artifact import Rejected, encrypt, decrypt
from tools.m40_kms_data_key import (
    encryption_context, generate_key, recover_key, trusted_receipt,
    validate_key_arn, key_ready,
)


@mock_aws
class M40KmsEnvelopeTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="m40-kms-")
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.client = boto3.client("kms", region_name="eu-west-1")
        self.arn = self.client.create_key(
            Description="Medicuria synthetic M40 CI key; no production role or patient data"
        )["KeyMetadata"]["Arn"]
        self.cell, self.facility, self.backup = (str(uuid.uuid4()) for _ in range(3))
        self.receipt = self.root / "sealed-dek.json"
        self.key = self.root / "generated-raw-data-key"
        self.recovered = self.root / "restored-key"

    def issue(self, **overrides):
        kwargs = dict(
            client=self.client, key_arn=self.arn, cell=self.cell,
            facility=self.facility, backup=self.backup,
            receipt_output=self.receipt, key_output=self.key,
        )
        kwargs.update(overrides)
        return generate_key(**kwargs)

    def recover(self, **overrides):
        kwargs = dict(
            client=self.client, key_arn=self.arn, cell=self.cell,
            facility=self.facility, backup=self.backup,
            receipt_input=self.receipt, key_output=self.recovered,
        )
        kwargs.update(overrides)
        return recover_key(**kwargs)

    def test_issue_and_recover_dek_can_encrypt_and_decrypt_real_synthetic_aesgcm_backup(self):
        issued = self.issue()
        self.assertTrue(issued["dataKeyReady"])
        self.assertEqual(issued["keyRef"], self.arn)
        self.assertEqual(self.key.stat().st_size, 32)
        self.assertEqual(stat.S_IMODE(self.key.stat().st_mode), 0o600)
        self.assertEqual(stat.S_IMODE(self.receipt.stat().st_mode), 0o600)
        receipt_bytes = self.receipt.read_bytes()
        self.assertNotIn(self.key.read_bytes(), receipt_bytes)
        self.assertEqual(json.loads(receipt_bytes)["algorithm"], "AWS_KMS_AES256_GDK")

        data = os.urandom(1024 * 1024 + 128)
        source = self.root / "synthetic-clinical-backup.dump"
        encrypted = self.root / "cipher.aead"
        restored = self.root / "restored.dump"
        source.write_bytes(data)
        digest = hashlib.sha256(data).hexdigest()
        encrypted_report = encrypt(
            source, encrypted, self.key, self.cell, self.facility, self.backup,
            self.arn,
        )
        self.assertTrue(encrypted_report["encrypted"])
        self.key.unlink()  # No active raw key required after encryption.
        result = self.recover()
        self.assertTrue(result["dataKeyRecovered"])
        self.assertFalse(result["clinicalRestoreAccepted"])
        self.assertEqual(stat.S_IMODE(self.recovered.stat().st_mode), 0o600)
        restored_report = decrypt(
            encrypted, restored, self.recovered, self.cell, self.facility,
            self.backup, self.arn, digest, len(data),
        )
        self.assertTrue(restored_report["restored"])
        self.assertEqual(restored.read_bytes(), data)

    def test_each_distinct_backup_request_generates_its_own_data_key_and_receipt(self):
        self.issue()
        first_key = self.key.read_bytes()
        second_id = str(uuid.uuid4())
        second_key = self.root / "second-key"
        second_receipt = self.root / "second-receipt"
        result = self.issue(backup=second_id, key_output=second_key,
                            receipt_output=second_receipt)
        self.assertTrue(result["dataKeyReady"])
        self.assertNotEqual(first_key, second_key.read_bytes())
        self.assertNotEqual(self.receipt.read_bytes(), second_receipt.read_bytes())

    def test_recovery_rejects_wrong_cell_facility_backup_before_decrypt(self):
        self.issue()
        for arg in ("cell", "facility", "backup"):
            with self.subTest(arg=arg), self.assertRaisesRegex(
                Rejected, "kms_receipt_scope_mismatch"
            ):
                self.recover(**{arg: str(uuid.uuid4())})
        self.assertFalse(self.recovered.exists())

    def test_wrong_kms_cmk_cannot_recover_sealed_data_key(self):
        self.issue()
        other = self.client.create_key(Description="unrelated key")["KeyMetadata"]["Arn"]
        with self.assertRaisesRegex(Rejected, "kms_receipt_scope_mismatch"):
            self.recover(key_arn=other)
        self.assertFalse(self.recovered.exists())

    def test_tampered_ciphertext_is_never_accepted_or_written_as_raw_key(self):
        self.issue()
        doc = json.loads(self.receipt.read_text())
        data = doc["sealedDataKeyBase64"]
        doc["sealedDataKeyBase64"] = ("A" if data[0] != "A" else "B") + data[1:]
        # Valid serialization but changed authenticated ciphertext.
        self.receipt.write_text(json.dumps(doc, sort_keys=True, separators=(",", ":")) + "\n")
        with self.assertRaisesRegex(Rejected, "kms_decrypt_denied"):
            self.recover()
        self.assertFalse(self.recovered.exists())

    def test_noncanonical_receipt_is_rejected_before_sdk_call(self):
        self.issue()
        payload = self.receipt.read_bytes()
        self.receipt.write_bytes(payload.replace(b'":', b'": '))
        with self.assertRaisesRegex(Rejected, "invalid_kms_receipt"):
            self.recover()
        self.assertFalse(self.recovered.exists())

    def test_generate_does_not_overwrite_existing_key_or_sealed_receipt(self):
        self.issue()
        key = self.key.read_bytes()
        receipt = self.receipt.read_bytes()
        with self.assertRaisesRegex(Rejected, "kms_output_already_exists"):
            self.issue()
        self.assertEqual(self.key.read_bytes(), key)
        self.assertEqual(self.receipt.read_bytes(), receipt)

    def test_recover_does_not_overwrite_existing_target_file(self):
        self.issue()
        self.recovered.write_bytes(b"existing")
        with self.assertRaisesRegex(Rejected, "kms_output_already_exists"):
            self.recover()
        self.assertEqual(self.recovered.read_bytes(), b"existing")

    def test_symlink_receipt_is_rejected_and_cannot_overwrite_target(self):
        self.issue()
        linked = self.root / "symlink-receipt"
        linked.symlink_to(self.receipt)
        with self.assertRaisesRegex(Rejected, "source_unavailable"):
            self.recover(receipt_input=linked)
        assert not self.recovered.exists()

    def test_invalid_scope_and_kms_identifier_are_rejected(self):
        for bad in ("alias/medicuria", "arn:aws:iam::123456789012:key/hi",
                    "arn:aws:kms:eu-west-1:123456789012:key/../bad", ""):
            with self.subTest(bad=bad), self.assertRaisesRegex(
                Rejected, "invalid_kms_key_arn"
            ):
                validate_key_arn(bad)
        with self.assertRaisesRegex(Rejected, "invalid_kms_backup_scope"):
            encryption_context(self.cell, str(uuid.UUID(int=0)), self.backup)

    def test_bad_kms_response_key_material_is_refused(self):
        with self.assertRaisesRegex(Rejected, "kms_invalid_plaintext_key"):
            key_ready(b"short")
        with self.assertRaisesRegex(Rejected, "kms_invalid_plaintext_key"):
            key_ready(None)

    def test_receipt_data_key_never_contains_plaintext_key_or_patient_payload(self):
        self.issue()
        receipt = json.loads(self.receipt.read_bytes())
        self.assertEqual(receipt["version"], 1)
        self.assertEqual(receipt["encryptionContext"][
            "medicuria:purpose"], "M40_BACKUP_DEK_V1")
        self.assertNotIn("plaintext", receipt)
        self.assertNotIn(self.key.read_bytes(), self.receipt.read_bytes())


if __name__ == "__main__":
    unittest.main()
