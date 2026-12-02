"""M40 end-to-end synthetic backup through actual boto3 KMS+S3 APIs and real AES-GCM.

Moto only emulates cloud APIs. Separate restricted wrappers model IAM operation
permissions but do not prove deployed provider IAM or KMS grant enforcement.
"""
import datetime as dt
import io
import os
from pathlib import Path
import tempfile
import unittest
import uuid

import boto3
from moto import mock_aws

from tools.m40_backup_chain import archive_with_kms, verify_and_restore_with_kms
from tools.m40_encrypt_backup_artifact import Rejected
from tools.m40_object_lock_archive import UTC


class RestrictedClient:
    def __init__(self, inner, allowed):
        self.inner, self.allowed = inner, frozenset(allowed)
    def __getattr__(self, op):
        if op not in self.allowed:
            raise AssertionError("cross_role_operation_denied:" + op)
        return getattr(self.inner, op)


@mock_aws
class M40FullBackupChainTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="m40-complete-")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.work = self.root / "restricted-worker"
        self.work.mkdir(mode=0o700)
        self.kms = boto3.client("kms", region_name="eu-west-1")
        self.s3 = boto3.client("s3", region_name="eu-west-1")
        self.arn = self.kms.create_key(Description="Medicuria disposable CI-only key")[
            "KeyMetadata"
        ]["Arn"]
        self.bucket = "medicuria-m40-complete-chain-ci"
        self.s3.create_bucket(
            Bucket=self.bucket, ObjectLockEnabledForBucket=True,
            CreateBucketConfiguration={"LocationConstraint": "eu-west-1"},
        )
        self.s3.put_bucket_versioning(
            Bucket=self.bucket, VersioningConfiguration={"Status": "Enabled"},
        )
        self.s3.put_object_lock_configuration(
            Bucket=self.bucket,
            ObjectLockConfiguration={
                "ObjectLockEnabled": "Enabled",
                "Rule": {"DefaultRetention": {"Mode": "COMPLIANCE", "Days": 90}},
            },
        )
        self.cell, self.facility, self.backup = (str(uuid.uuid4()) for _ in range(3))
        self.source = self.root / "synthetic-postgres-basebackup.tar"
        self.source.write_bytes(os.urandom(1024 * 1024 + 81))
        self.sealed = self.root / "independent-sealed-receipt"
        self.restored = self.root / "quarantine-restored.tar"
        self.now = dt.datetime(2026, 11, 7, 21, 0, tzinfo=UTC)
        self.producer_kms = RestrictedClient(self.kms, {"generate_data_key"})
        self.restore_kms = RestrictedClient(self.kms, {"decrypt"})
        self.producer_s3 = RestrictedClient(
            self.s3,
            {"get_bucket_versioning", "get_object_lock_configuration", "put_object"},
        )
        self.verifier_s3 = RestrictedClient(
            self.s3,
            {"get_bucket_versioning", "get_object_lock_configuration",
             "head_object", "get_object"},
        )

    def upload(self):
        return archive_with_kms(
            kms_producer=self.producer_kms, object_producer=self.producer_s3,
            source=self.source, workspace=self.work,
            sealed_receipt_out=self.sealed, bucket=self.bucket, key_arn=self.arn,
            cell=self.cell, facility=self.facility, backup=self.backup,
            retention_days=90, now=self.now,
        )

    def restore(self, manifest, **overrides):
        args = dict(
            object_verifier=self.verifier_s3, kms_restorer=self.restore_kms,
            workspace=self.work, sealed_receipt_in=self.sealed,
            restored_output=self.restored, bucket=self.bucket, key_arn=self.arn,
            cell=self.cell, facility=self.facility, backup=self.backup,
            version_id=manifest["versionId"],
            ciphertext_sha256=manifest["ciphertextSha256"],
            ciphertext_size=manifest["ciphertextSize"],
            plaintext_sha256=manifest["plaintextSha256"],
            plaintext_size=manifest["plaintextSize"],
            min_retention=self.now + dt.timedelta(days=90),
        )
        args.update(overrides)
        return verify_and_restore_with_kms(**args)

    def test_real_kms_aesgcm_immutable_s3_version_full_hash_kms_decrypt_and_quarantine_restore(self):
        manifest = self.upload()
        self.assertEqual(manifest["status"], "ARCHIVED_UNVERIFIED")
        self.assertFalse(manifest["clinicalRestoreAccepted"])
        self.assertEqual(manifest["plaintextSize"], self.source.stat().st_size)
        self.assertGreater(manifest["ciphertextSize"], manifest["plaintextSize"])
        self.assertFalse(any(self.work.iterdir()), "transient keys/ciphertext removed")
        proof = self.restore(manifest)
        self.assertTrue(proof["restored"])
        self.assertFalse(proof["clinicalRestoreAccepted"])
        self.assertEqual(
            proof["proof"],
            "remote_immutable_version+full_cipher_digest+kms_dek+gcm_tag+plaintext_digest",
        )
        self.assertEqual(self.restored.read_bytes(), self.source.read_bytes())
        self.assertFalse(any(self.work.iterdir()), "transient restored key removed")
        self.assertNotIn(self.source.read_bytes()[:100], self.sealed.read_bytes())
        self.assertNotIn(self.source.read_bytes()[:100],
                         self.s3.get_object(
                             Bucket=self.bucket,Key=manifest["objectKey"],
                             VersionId=manifest["versionId"])["Body"].read())

    def test_wrong_remote_version_is_refused_before_kms_decrypt(self):
        m = self.upload()
        self.assertRaises(
            Rejected, self.restore, m, version_id="not-a-real-version",
        )
        self.assertFalse(self.restored.exists())

    def test_wrong_hospital_facility_and_backup_never_release_plaintext(self):
        m = self.upload()
        for field in ("cell", "facility", "backup"):
            with self.subTest(field=field), self.assertRaises(Rejected):
                self.restore(m, **{field: str(uuid.uuid4())})
        self.assertFalse(self.restored.exists())

    def test_incorrect_minimum_retention_fails_before_kms_decrypt(self):
        m = self.upload()
        with self.assertRaisesRegex(Rejected, "object_retention_insufficient"):
            self.restore(m, min_retention=self.now + dt.timedelta(days=91))
        self.assertFalse(self.restored.exists())

    def test_ciphertext_hash_mismatch_does_not_start_kms_recovery(self):
        m = self.upload()
        with self.assertRaises(Rejected):
            self.restore(m, ciphertext_sha256="0" * 64)
        self.assertFalse(self.restored.exists())

    def test_catalogue_plaintext_digest_mismatch_fails_before_plaintext_promotion(self):
        m = self.upload()
        with self.assertRaisesRegex(Rejected, "catalogue_envelope_mismatch"):
            self.restore(m, plaintext_sha256="0" * 64)
        self.assertFalse(self.restored.exists())
        self.assertFalse(any(self.work.iterdir()))

    def test_kms_receipt_wrong_backup_key_never_promotes_plaintext(self):
        m = self.upload()
        unrelated = self.kms.create_key(Description="wrong CMK")["KeyMetadata"]["Arn"]
        with self.assertRaisesRegex(Rejected, "kms_receipt_scope_mismatch"):
            self.restore(m, key_arn=unrelated)
        self.assertFalse(self.restored.exists())

    def test_remote_tampering_on_second_read_is_detected_after_initial_verification(self):
        m = self.upload()

        class TamperedSecondRead:
            def __init__(self, base):
                self.base = base
                self.reads = 0
            def __getattr__(self, op):
                return getattr(self.base, op)
            def get_object(self, **kwargs):
                result = self.base.get_object(**kwargs)
                self.reads += 1
                if self.reads == 2:
                    data = bytearray(result["Body"].read())
                    result["Body"].close()
                    data[-20] ^= 1
                    result["Body"] = io.BytesIO(data)
                return result

        with self.assertRaisesRegex(Rejected, "backup_ciphertext_digest_mismatch"):
            self.restore(m, object_verifier=TamperedSecondRead(self.verifier_s3))
        self.assertFalse(self.restored.exists())

    def test_cannot_reuse_backup_receipt_or_overwrite_restore_target(self):
        m = self.upload()
        with self.assertRaisesRegex(Rejected, "trusted_new_receipt_required"):
            self.upload()
        self.restored.write_bytes(b"existing quarantine")
        with self.assertRaisesRegex(Rejected, "trusted_new_restore_output_required"):
            self.restore(m)
        self.assertEqual(self.restored.read_bytes(), b"existing quarantine")


if __name__ == "__main__":
    unittest.main()
