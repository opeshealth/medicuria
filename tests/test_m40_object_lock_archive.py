"""M40 S3 Object Lock archive: actual AWS S3 API calls against a moto S3 emulator.

No cloud credentials or real patient data. Emulation validates source semantics,
not deployed cloud provider immutability, independent IAM, retention or RPO/RTO.
"""
import datetime as dt
import hashlib
import io
import os
from pathlib import Path
import tempfile
import unittest
import uuid

import boto3
from moto import mock_aws

from tools.m40_encrypt_backup_artifact import encrypt, Rejected
from tools.m40_object_lock_archive import (
    UTC, archive_key, metadata, s3_client, upload_locked, verify_locked_version,
    check_cipher_file, check_bucket,
)


@mock_aws
class ObjectLockArchiveTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="m40-offsite-")
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.bucket = "medicuria-m40-ci-object-lock"
        self.client = boto3.client("s3", region_name="us-east-1")
        self.client.create_bucket(Bucket=self.bucket, ObjectLockEnabledForBucket=True)
        self.client.put_bucket_versioning(
            Bucket=self.bucket, VersioningConfiguration={"Status": "Enabled"}
        )
        self.client.put_object_lock_configuration(
            Bucket=self.bucket,
            ObjectLockConfiguration={
                "ObjectLockEnabled": "Enabled",
                "Rule": {"DefaultRetention": {"Mode": "COMPLIANCE", "Days": 90}},
            },
        )
        self.now = dt.datetime(2026, 11, 7, 21, 0, tzinfo=UTC)
        self.cell, self.facility, self.backup = (str(uuid.uuid4()) for _ in range(3))
        self.key_ref = "kms:synthetic-ci/independent-per-backup-key"
        self.key = self.root / "key.bin"
        self.key.write_bytes(os.urandom(32))
        self.plain = self.root / "plain.dump"
        self.plain.write_bytes(os.urandom(300_000))
        self.cipher = self.root / "cipher.aead"
        encrypt(
            self.plain, self.cipher, self.key, self.cell, self.facility,
            self.backup, self.key_ref,
        )
        self.digest = hashlib.sha256(self.cipher.read_bytes()).hexdigest()
        self.size = self.cipher.stat().st_size
        self.identity = metadata(
            self.cell, self.facility, self.backup, self.digest, self.size
        )

    def upload(self, **kwargs):
        params = dict(
            client=self.client, bucket=self.bucket, source=self.cipher,
            cell=self.cell, facility=self.facility, backup=self.backup,
            digest=self.digest, size=self.size, days=90, now=self.now,
        )
        params.update(kwargs)
        return upload_locked(**params)

    def inspect(self, **kwargs):
        result = self.upload() if kwargs.pop("fresh", False) else None
        params = dict(
            client=self.client, bucket=self.bucket,
            version=result["versionId"] if result is not None else self.version,
            cell=self.cell, facility=self.facility, backup=self.backup,
            digest=self.digest, size=self.size,
            min_retention=self.now + dt.timedelta(days=90),
        )
        params.update(kwargs)
        return verify_locked_version(**params)

    def test_upload_actual_encrypted_object_with_compliance_retention_and_separate_readback(self):
        result = self.upload()
        self.version = result["versionId"]
        self.assertTrue(result["archived"])
        self.assertEqual(result["status"], "ARCHIVED_UNVERIFIED")
        self.assertEqual(result["ciphertextSize"], self.size)
        self.assertIn(self.cell, result["objectKey"])
        self.assertIn(self.backup, result["objectKey"])
        self.assertEqual(
            self.client.head_object(
                Bucket=self.bucket, Key=result["objectKey"],
                VersionId=self.version,
            )["ObjectLockMode"], "COMPLIANCE"
        )
        verified = self.inspect()
        self.assertTrue(verified["verified"])
        self.assertFalse(verified["clinicalRestoreAccepted"])
        self.assertEqual(verified["proof"], "remote_ciphertext_digest_and_version_lock")
        self.assertEqual(verified["ciphertextSha256"], self.digest)

    def test_producer_never_uses_object_read_privileges(self):
        class RestrictedProducer:
            def __init__(self, inner):
                self.inner = inner
            def __getattr__(self, name):
                if name in ("head_object", "get_object", "get_object_retention"):
                    raise AssertionError("producer_must_not_read_back_object")
                return getattr(self.inner, name)

        published = self.upload(client=RestrictedProducer(self.client))
        self.assertEqual(published["status"], "ARCHIVED_UNVERIFIED")
        self.assertIn("requestedRetainUntil", published)
        self.assertNotIn("retainUntil", published)
        self.version = published["versionId"]
        self.assertTrue(self.inspect()["verified"])

    def test_same_content_uses_deterministic_key_and_cannot_be_uploaded_again(self):
        self.upload()
        with self.assertRaisesRegex(Rejected, "immutable_archive_upload_denied"):
            self.upload()

    def test_requires_real_bucket_object_lock_and_versioning(self):
        self.client.put_bucket_versioning(
            Bucket=self.bucket, VersioningConfiguration={"Status": "Suspended"}
        )
        with self.assertRaisesRegex(Rejected, "bucket_not_immutable"):
            self.upload()

    def test_refuses_unencrypted_plaintext_even_with_matching_catalogue_digest(self):
        digest = hashlib.sha256(self.plain.read_bytes()).hexdigest()
        with self.assertRaisesRegex(Rejected, "not_m40_encrypted_artifact"):
            self.upload(source=self.plain, digest=digest, size=self.plain.stat().st_size)

    def test_refuses_correct_ciphertext_with_wrong_independent_catalogue_scope(self):
        with self.assertRaisesRegex(Rejected, "envelope_scope_mismatch"):
            self.upload(cell=str(uuid.uuid4()))
        with self.assertRaisesRegex(Rejected, "envelope_scope_mismatch"):
            self.upload(facility=str(uuid.uuid4()))
        with self.assertRaisesRegex(Rejected, "envelope_scope_mismatch"):
            self.upload(backup=str(uuid.uuid4()))

    def test_refuses_catalogue_digest_and_size_mismatches_before_upload(self):
        with self.assertRaisesRegex(Rejected, "catalogue_ciphertext_mismatch"):
            self.upload(digest="0" * 64)
        with self.assertRaisesRegex(Rejected, "catalogue_ciphertext_mismatch"):
            self.upload(size=self.size + 1)

    def test_wrong_version_id_or_scope_never_claims_verified(self):
        result = self.upload()
        self.version = result["versionId"]
        with self.assertRaisesRegex(Rejected, "object_version_unavailable"):
            self.inspect(version="not-a-real-version")
        with self.assertRaisesRegex(Rejected, "object_version_unavailable"):
            self.inspect(cell=str(uuid.uuid4()))

    def test_refuses_unmet_independent_minimum_retention(self):
        result = self.upload()
        self.version = result["versionId"]
        with self.assertRaisesRegex(Rejected, "object_retention_insufficient"):
            self.inspect(min_retention=self.now + dt.timedelta(days=91))

    def test_readback_hasher_rejects_mutated_remote_ciphertext(self):
        result = self.upload()
        self.version = result["versionId"]

        class TamperedGet:
            def __init__(self, inner):
                self.inner = inner
            def __getattr__(self, key):
                return getattr(self.inner, key)
            def get_object(self, **kwargs):
                response = self.inner.get_object(**kwargs)
                payload = bytearray(response["Body"].read())
                response["Body"].close()
                payload[-1] ^= 0x10
                response["Body"] = io.BytesIO(payload)
                return response

        with self.assertRaisesRegex(Rejected, "ciphertext_integrity_failed"):
            self.inspect(client=TamperedGet(self.client))

    def test_rejects_corrupt_object_metadata_even_if_body_is_authentic(self):
        result = self.upload()
        self.version = result["versionId"]

        class TamperedHead:
            def __init__(self, inner):
                self.inner = inner
            def __getattr__(self, key):
                return getattr(self.inner, key)
            def head_object(self, **kwargs):
                head = self.inner.head_object(**kwargs)
                head["Metadata"] = dict(head["Metadata"], facility=str(uuid.uuid4()))
                return head

        with self.assertRaisesRegex(Rejected, "object_metadata_mismatch"):
            self.inspect(client=TamperedHead(self.client))

    def test_rejects_wrong_policy_and_bucket_names(self):
        with self.assertRaisesRegex(Rejected, "invalid_retention_policy"):
            self.upload(days=0)
        with self.assertRaisesRegex(Rejected, "invalid_retention_policy"):
            self.upload(days=3660)
        for name in ("bad_bucket", "a..b.example", "10.0.0.1", ""):
            with self.assertRaises(Rejected):
                check_bucket(name)

    def test_untrusted_endpoint_cannot_redirect_workload_credentials(self):
        for endpoint, host in (
            ("http://minio.example:9000", "minio.example"),
            ("https://wrong.example", "trusted.example"),
            ("https://username:password@trusted.example", "trusted.example"),
            ("https://trusted.example/evil", "trusted.example"),
        ):
            with self.subTest(endpoint=endpoint), self.assertRaisesRegex(
                Rejected, "untrusted_archive_endpoint"
            ):
                s3_client(endpoint, host)

    def test_local_ciphertext_verification_does_not_expose_plaintext(self):
        check_cipher_file(self.cipher, self.identity)
        self.assertNotIn(self.plain.read_bytes()[:24], self.cipher.read_bytes())

    def test_already_archived_ciphertext_can_only_be_verified_with_exact_backup_id(self):
        self.version = self.upload()["versionId"]
        self.assertTrue(self.inspect()["verified"])
        with self.assertRaisesRegex(Rejected, "object_version_unavailable"):
            self.inspect(backup=str(uuid.uuid4()))


if __name__ == "__main__":
    unittest.main()
