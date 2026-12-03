#!/usr/bin/env python3
"""M40 KMS and object-store ports for the recovery drill.

Providers are selected by configuration only; with no configuration, selection is refused. The local-test providers
exist so the drill can run on the container stack: they need an explicit opt-in and are refused in a production
environment. Key material is never logged and no endpoint or credential ships here.
"""
from __future__ import annotations

import datetime as dt
import os
import re
from pathlib import Path
from typing import Mapping, Protocol

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9._/-]{0,255}\Z")
SCOPE = re.compile(r"[A-Za-z0-9._:/-]{1,256}\Z")
ARN = re.compile(r"arn:(?:aws|aws-us-gov|aws-cn):kms:[a-z0-9-]+:\d{12}:key/[0-9a-fA-F-]{36}\Z")
BUCKET = re.compile(r"[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]\Z")
PRODUCTION = {"prod", "production", "live"}


class ConfigurationRefused(Exception):
    """Provider configuration is absent, incomplete or not allowed here."""


class KeyRecoveryRefused(Exception):
    """A sealed data key could not be recovered for this scope."""


class KeyProvider(Protocol):
    name: str
    key_ref: str
    def issue_key(self, scope: str) -> tuple[bytearray, bytes]: ...
    def recover_key(self, scope: str, sealed: bytes) -> bytearray: ...


class ObjectStore(Protocol):
    name: str
    def put(self, name: str, source: Path) -> None: ...
    def get(self, name: str, destination: Path) -> None: ...
    def list(self, prefix: str) -> list[str]: ...


def _name(value: str) -> str:
    if not isinstance(value, str) or not NAME.fullmatch(value) or ".." in value.split("/"):
        raise ConfigurationRefused("invalid_object_name")
    return value


def _scope(value: str) -> str:
    if not isinstance(value, str) or not SCOPE.fullmatch(value):
        raise ConfigurationRefused("invalid_key_scope")
    return value


class LocalTestKeyProvider:
    """AES-GCM key wrapping under a local master key file. Test use only: it offers no HSM or custody separation."""
    name = "local-test"
    key_ref = "local-test-kms"

    def __init__(self, root: Path):
        root.mkdir(parents=True, exist_ok=True)
        path = root / "master.key"
        if not path.exists():
            descriptor = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY | getattr(os, "O_BINARY", 0), 0o600)
            with os.fdopen(descriptor, "wb") as out:
                out.write(os.urandom(32))
        self._master = AESGCM(path.read_bytes())

    def issue_key(self, scope: str) -> tuple[bytearray, bytes]:
        key = bytearray(os.urandom(32))
        nonce = os.urandom(12)
        return key, nonce + self._master.encrypt(nonce, bytes(key), _scope(scope).encode())

    def recover_key(self, scope: str, sealed: bytes) -> bytearray:
        try:
            return bytearray(self._master.decrypt(sealed[:12], sealed[12:], _scope(scope).encode()))
        except (InvalidTag, ValueError) as exc:
            raise KeyRecoveryRefused("key_recovery_refused") from exc


class LocalTestObjectStore:
    """Write-once directory standing in for an immutable bucket. Test use only."""
    name = "local-test"

    def __init__(self, root: Path):
        root.mkdir(parents=True, exist_ok=True)
        self._root = root.resolve()

    def _path(self, name: str) -> Path:
        path = (self._root / _name(name)).resolve()
        if self._root not in path.parents:
            raise ConfigurationRefused("invalid_object_name")
        return path

    def put(self, name: str, source: Path) -> None:
        path = self._path(name)
        path.parent.mkdir(parents=True, exist_ok=True)
        try:
            descriptor = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY | getattr(os, "O_BINARY", 0), 0o600)
        except FileExistsError as exc:
            raise ConfigurationRefused("object_already_exists") from exc
        with os.fdopen(descriptor, "wb") as out, source.open("rb") as data:
            while chunk := data.read(1024 * 1024):
                out.write(chunk)

    def get(self, name: str, destination: Path) -> None:
        with self._path(name).open("rb") as data, destination.open("wb") as out:
            while chunk := data.read(1024 * 1024):
                out.write(chunk)

    def list(self, prefix: str) -> list[str]:
        return sorted(
            p.relative_to(self._root).as_posix() for p in self._root.rglob("*")
            if p.is_file() and p.relative_to(self._root).as_posix().startswith(prefix)
        )


class AwsKmsKeyProvider:
    name = "aws-kms"

    def __init__(self, client, key_arn: str):
        if not ARN.fullmatch(key_arn or ""):
            raise ConfigurationRefused("invalid_kms_key_arn")
        self._client = client
        self.key_ref = key_arn

    def issue_key(self, scope: str) -> tuple[bytearray, bytes]:
        reply = self._client.generate_data_key(
            KeyId=self.key_ref, KeySpec="AES_256", EncryptionContext={"medicuriaM40Scope": _scope(scope)})
        return bytearray(reply["Plaintext"]), reply["CiphertextBlob"]

    def recover_key(self, scope: str, sealed: bytes) -> bytearray:
        try:
            reply = self._client.decrypt(
                CiphertextBlob=sealed, KeyId=self.key_ref, EncryptionContext={"medicuriaM40Scope": _scope(scope)})
        except Exception as exc:
            raise KeyRecoveryRefused("key_recovery_refused") from exc
        return bytearray(reply["Plaintext"])


class S3ObjectLockStore:
    """Writes COMPLIANCE-locked objects and never overwrites one."""
    name = "s3-object-lock"

    def __init__(self, client, bucket: str, retention_days: int):
        if not BUCKET.fullmatch(bucket or ""):
            raise ConfigurationRefused("invalid_bucket")
        if not isinstance(retention_days, int) or retention_days < 1:
            raise ConfigurationRefused("invalid_retention_days")
        lock = client.get_object_lock_configuration(Bucket=bucket).get("ObjectLockConfiguration", {})
        if lock.get("ObjectLockEnabled") != "Enabled":
            raise ConfigurationRefused("object_lock_not_enabled")
        self._client, self._bucket, self._days = client, bucket, retention_days

    def put(self, name: str, source: Path) -> None:
        until = dt.datetime.now(dt.timezone.utc) + dt.timedelta(days=self._days)
        with source.open("rb") as body:
            self._client.put_object(
                Bucket=self._bucket, Key=_name(name), Body=body, IfNoneMatch="*",
                ObjectLockMode="COMPLIANCE", ObjectLockRetainUntilDate=until)

    def get(self, name: str, destination: Path) -> None:
        self._client.download_file(self._bucket, _name(name), str(destination))

    def list(self, prefix: str) -> list[str]:
        names: list[str] = []
        for page in self._client.get_paginator("list_objects_v2").paginate(Bucket=self._bucket, Prefix=prefix):
            names.extend(item["Key"] for item in page.get("Contents", []))
        return sorted(names)


def _local_root(env: Mapping[str, str], allow_local_test: bool) -> Path:
    if not allow_local_test:
        raise ConfigurationRefused("local_test_provider_not_allowed")
    if env.get("MEDICURIA_ENVIRONMENT", "").strip().lower() in PRODUCTION:
        raise ConfigurationRefused("local_test_provider_refused_in_production")
    root = env.get("MEDICURIA_M40_LOCAL_TEST_ROOT", "")
    if not root:
        raise ConfigurationRefused("local_test_root_required")
    return Path(root)


def key_provider_from_env(env: Mapping[str, str], allow_local_test: bool = False) -> KeyProvider:
    kind = env.get("MEDICURIA_M40_KMS_PROVIDER", "")
    if kind == "local-test":
        return LocalTestKeyProvider(_local_root(env, allow_local_test) / "kms")
    if kind == "aws-kms":
        arn = env.get("MEDICURIA_M40_KMS_KEY_ARN", "")
        if not ARN.fullmatch(arn):
            raise ConfigurationRefused("invalid_kms_key_arn")
        import boto3
        return AwsKmsKeyProvider(boto3.client("kms"), arn)
    raise ConfigurationRefused("kms_provider_not_configured")


def object_store_from_env(env: Mapping[str, str], allow_local_test: bool = False) -> ObjectStore:
    kind = env.get("MEDICURIA_M40_OBJECT_STORE", "")
    if kind == "local-test":
        return LocalTestObjectStore(_local_root(env, allow_local_test) / "objects")
    if kind == "s3-object-lock":
        import boto3
        try:
            days = int(env.get("MEDICURIA_M40_S3_RETENTION_DAYS", ""))
        except ValueError as exc:
            raise ConfigurationRefused("invalid_retention_days") from exc
        client = boto3.client("s3", endpoint_url=env.get("MEDICURIA_M40_S3_ENDPOINT_URL") or None)
        return S3ObjectLockStore(client, env.get("MEDICURIA_M40_S3_BUCKET", ""), days)
    raise ConfigurationRefused("object_store_not_configured")
