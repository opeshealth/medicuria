"""M40 recovery provider ports and encrypted shipping. The real container drill runs in m40-pitr-drill-ci.yml."""
from __future__ import annotations

import tempfile
import unittest
import uuid
from pathlib import Path

import boto3
from moto import mock_aws

from tools.m40_encrypt_backup_artifact import Rejected
from tools.m40_pitr_drill import fetch_and_open, seal_and_ship, sha256
from tools.m40_recovery_providers import (
    AwsKmsKeyProvider, ConfigurationRefused, KeyRecoveryRefused, LocalTestKeyProvider, LocalTestObjectStore,
    S3ObjectLockStore, key_provider_from_env, object_store_from_env,
)


class Base(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.root = Path(self._tmp.name)


class Selection(Base):
    def env(self, **extra: str) -> dict[str, str]:
        return {"MEDICURIA_M40_LOCAL_TEST_ROOT": str(self.root), **extra}

    def refused(self, function, env, code, **kwargs) -> None:
        with self.assertRaises(ConfigurationRefused) as caught:
            function(env, **kwargs)
        self.assertEqual(code, str(caught.exception))

    def test_no_configuration_is_refused(self) -> None:
        self.refused(key_provider_from_env, {}, "kms_provider_not_configured")
        self.refused(object_store_from_env, {}, "object_store_not_configured")
        self.refused(key_provider_from_env, {"MEDICURIA_M40_KMS_PROVIDER": "other"}, "kms_provider_not_configured")

    def test_local_test_providers_need_opt_in(self) -> None:
        env = self.env(MEDICURIA_M40_KMS_PROVIDER="local-test", MEDICURIA_M40_OBJECT_STORE="local-test")
        self.refused(key_provider_from_env, env, "local_test_provider_not_allowed")
        self.refused(object_store_from_env, env, "local_test_provider_not_allowed")
        self.assertEqual("local-test", key_provider_from_env(env, allow_local_test=True).name)
        self.assertEqual("local-test", object_store_from_env(env, allow_local_test=True).name)

    def test_local_test_providers_refused_in_production(self) -> None:
        for value in ("production", "PROD", " live "):
            env = self.env(MEDICURIA_M40_KMS_PROVIDER="local-test", MEDICURIA_ENVIRONMENT=value)
            self.refused(key_provider_from_env, env, "local_test_provider_refused_in_production", allow_local_test=True)

    def test_local_test_root_required(self) -> None:
        self.refused(key_provider_from_env, {"MEDICURIA_M40_KMS_PROVIDER": "local-test"}, "local_test_root_required",
                     allow_local_test=True)

    def test_incomplete_cloud_configuration_is_refused(self) -> None:
        self.refused(key_provider_from_env, {"MEDICURIA_M40_KMS_PROVIDER": "aws-kms", "AWS_DEFAULT_REGION": "eu-west-1"},
                     "invalid_kms_key_arn")
        self.refused(object_store_from_env, {"MEDICURIA_M40_OBJECT_STORE": "s3-object-lock",
                                             "MEDICURIA_M40_S3_RETENTION_DAYS": "x"}, "invalid_retention_days")


class LocalProviders(Base):
    def test_key_is_bound_to_scope(self) -> None:
        provider = LocalTestKeyProvider(self.root / "kms")
        key, sealed = provider.issue_key("a/b/c")
        self.assertEqual(32, len(key))
        self.assertEqual(key, provider.recover_key("a/b/c", sealed))
        with self.assertRaises(KeyRecoveryRefused):
            provider.recover_key("a/b/d", sealed)
        with self.assertRaises(KeyRecoveryRefused):
            provider.recover_key("a/b/c", sealed[:-1] + bytes([sealed[-1] ^ 1]))

    def test_store_is_write_once_and_rejects_traversal(self) -> None:
        store = LocalTestObjectStore(self.root / "objects")
        source = self.root / "s"
        source.write_bytes(b"one")
        store.put("a/b", source)
        with self.assertRaises(ConfigurationRefused):
            store.put("a/b", source)
        for bad in ("../x", "a/../../x", "/abs"):
            with self.assertRaises(ConfigurationRefused):
                store.put(bad, source)
        self.assertEqual(["a/b"], store.list("a/"))


class Shipping(Base):
    def setUp(self) -> None:
        super().setUp()
        self.keys = LocalTestKeyProvider(self.root / "kms")
        self.store = LocalTestObjectStore(self.root / "objects")
        self.work = self.root / "work"
        self.work.mkdir()
        self.plain = self.root / "plain"
        self.plain.write_bytes(b"synthetic backup bytes" * 2048)
        self.entry = seal_and_ship(self.keys, self.store, "x/one.enc", self.plain, self.work)

    def rewrite(self, name: str) -> dict[str, object]:
        copy = self.root / "copy"
        self.store.get(str(self.entry["name"]), copy)
        raw = bytearray(copy.read_bytes())
        raw[len(raw) // 2] ^= 1
        copy.write_bytes(bytes(raw))
        self.store.put(name, copy)
        return {**self.entry, "name": name, "cipherSha256": sha256(copy)}

    def test_round_trip_leaves_no_key_or_plaintext_in_store(self) -> None:
        out = self.root / "out"
        fetch_and_open(self.keys, self.store, self.entry, out, self.work)
        self.assertEqual(self.plain.read_bytes(), out.read_bytes())
        self.assertEqual([], list(self.work.iterdir()))
        stored = (self.root / "objects" / "x" / "one.enc").read_bytes()
        self.assertNotIn(b"synthetic backup bytes", stored)

    def test_catalogue_digest_mismatch_refused_before_key_recovery(self) -> None:
        entry = {**self.entry, "cipherSha256": "0" * 64}
        with self.assertRaises(Rejected):
            fetch_and_open(self.keys, self.store, entry, self.root / "out", self.work)

    def test_tamper_with_matching_digest_refused_by_authentication(self) -> None:
        with self.assertRaises(Rejected):
            fetch_and_open(self.keys, self.store, self.rewrite("x/tampered.enc"), self.root / "out", self.work)

    def test_wrong_scope_refused(self) -> None:
        entry = {**self.entry, "objectId": str(uuid.uuid4())}
        with self.assertRaises(KeyRecoveryRefused):
            fetch_and_open(self.keys, self.store, entry, self.root / "out", self.work)

    def test_plaintext_expectation_mismatch_refused(self) -> None:
        entry = {**self.entry, "plainSha256": "0" * 64}
        with self.assertRaises(Rejected):
            fetch_and_open(self.keys, self.store, entry, self.root / "out", self.work)


class CloudProviders(Base):
    """Exercise the cloud adapters against moto emulators; no cloud account is involved."""

    @mock_aws
    def test_kms_round_trip_is_bound_to_scope(self) -> None:
        client = boto3.client("kms", region_name="eu-west-1")
        arn = client.create_key()["KeyMetadata"]["Arn"]
        provider = AwsKmsKeyProvider(client, arn)
        key, sealed = provider.issue_key("a/b/c")
        self.assertEqual(key, provider.recover_key("a/b/c", sealed))
        with self.assertRaises(KeyRecoveryRefused):
            provider.recover_key("a/b/d", sealed)

    @mock_aws
    def test_s3_requires_object_lock_and_round_trips(self) -> None:
        client = boto3.client("s3", region_name="us-east-1")
        client.create_bucket(Bucket="m40-unlocked")
        with self.assertRaises(Exception):
            S3ObjectLockStore(client, "m40-unlocked", 1)
        client.create_bucket(Bucket="m40-locked", ObjectLockEnabledForBucket=True)
        client.put_object_lock_configuration(
            Bucket="m40-locked", ObjectLockConfiguration={"ObjectLockEnabled": "Enabled"})
        store = S3ObjectLockStore(client, "m40-locked", 1)
        source = self.root / "s"
        source.write_bytes(b"cipher")
        store.put("drill/a.enc", source)
        out = self.root / "o"
        store.get("drill/a.enc", out)
        self.assertEqual(b"cipher", out.read_bytes())
        self.assertEqual(["drill/a.enc"], store.list("drill/"))
        head = client.head_object(Bucket="m40-locked", Key="drill/a.enc")
        self.assertEqual("COMPLIANCE", head["ObjectLockMode"])

    def test_invalid_cloud_settings_refused(self) -> None:
        with self.assertRaises(ConfigurationRefused):
            AwsKmsKeyProvider(object(), "not-an-arn")
        with self.assertRaises(ConfigurationRefused):
            S3ObjectLockStore(object(), "BAD", 1)
        with self.assertRaises(ConfigurationRefused):
            S3ObjectLockStore(object(), "m40-locked", 0)


if __name__ == "__main__":
    unittest.main()
