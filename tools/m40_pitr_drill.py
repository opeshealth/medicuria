#!/usr/bin/env python3
"""M40 timed restore drill on disposable PostgreSQL 18.6 containers with synthetic data.

Flow: WAL archiving primary -> physical base backup -> commit before target -> accidental delete after target ->
encrypt and ship base and WAL through the configured KMS and object store -> destroy primary and its volume ->
fetch, verify, decrypt -> PITR with promotion -> prove content equals the target state and the cluster is writable.
Negative checks: a tampered object and a wrong key scope are refused, and recovery without WAL does not open.

Measured seconds describe this synthetic dataset and machine only; they are not an RPO/RTO for any hospital cell.
Only containers and volumes created by this run are touched.

Usage: SYNQORIA_M40_KMS_PROVIDER=local-test SYNQORIA_M40_OBJECT_STORE=local-test SYNQORIA_M40_LOCAL_TEST_ROOT=<dir> \
  python -m tools.m40_pitr_drill --allow-local-test-providers --evidence evidence.json
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import io
import json
import os
import secrets
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
import uuid
from pathlib import Path

from tools.m40_encrypt_backup_artifact import Rejected, decrypt, encrypt
from tools.m40_recovery_providers import (
    ConfigurationRefused, KeyProvider, KeyRecoveryRefused, ObjectStore, key_provider_from_env, object_store_from_env,
)

IMAGE = "postgres:18.6"
CELL = "6a000000-0000-4000-8000-0000000000a1"
FACILITY = "6a100000-0000-4000-8000-0000000000a2"
DATABASE = "m40_drill"
PGDATA = "/var/lib/postgresql/18/docker"
DIGEST_SQL = ("SELECT md5(string_agg(id::text||':'||marker, ',' ORDER BY id))||':'||count(*) "
              "FROM public.m40_drill_probe")


class DrillFailed(Exception):
    pass


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        while chunk := source.read(1024 * 1024):
            digest.update(chunk)
    return digest.hexdigest()


def seal_and_ship(keys: KeyProvider, store: ObjectStore, name: str, plain: Path, work: Path) -> dict[str, object]:
    object_id = str(uuid.uuid4())
    scope = f"{CELL}/{FACILITY}/{object_id}"
    key, sealed = keys.issue_key(scope)
    key_path = work / f"{object_id}.key"
    cipher = work / f"{object_id}.enc"
    try:
        descriptor = os.open(key_path, os.O_CREAT | os.O_EXCL | os.O_WRONLY | getattr(os, "O_BINARY", 0), 0o600)
        with os.fdopen(descriptor, "wb") as out:
            out.write(bytes(key))
        encrypt(plain, cipher, key_path, CELL, FACILITY, object_id, keys.key_ref)
        store.put(name, cipher)
        return {"name": name, "objectId": object_id, "sealedKey": base64.b64encode(sealed).decode(),
                "plainSha256": sha256(plain), "plainSize": plain.stat().st_size, "cipherSha256": sha256(cipher)}
    finally:
        key[:] = b"\x00" * len(key)
        key_path.unlink(missing_ok=True)
        cipher.unlink(missing_ok=True)


def fetch_and_open(keys: KeyProvider, store: ObjectStore, entry: dict[str, object], output: Path, work: Path) -> None:
    """Catalogue entries are the trusted expectation; object store contents are not trusted until verified."""
    object_id = str(entry["objectId"])
    cipher = work / f"{object_id}.fetched"
    key_path = work / f"{object_id}.recovered"
    store.get(str(entry["name"]), cipher)
    key = bytearray()
    try:
        if sha256(cipher) != entry["cipherSha256"]:
            raise Rejected("ciphertext_digest_mismatch")
        key = keys.recover_key(f"{CELL}/{FACILITY}/{object_id}", base64.b64decode(str(entry["sealedKey"])))
        descriptor = os.open(key_path, os.O_CREAT | os.O_EXCL | os.O_WRONLY | getattr(os, "O_BINARY", 0), 0o600)
        with os.fdopen(descriptor, "wb") as out:
            out.write(bytes(key))
        decrypt(cipher, output, key_path, CELL, FACILITY, object_id, keys.key_ref,
                str(entry["plainSha256"]), int(entry["plainSize"]))
    finally:
        key[:] = b"\x00" * len(key)
        key_path.unlink(missing_ok=True)
        cipher.unlink(missing_ok=True)


class Stack:
    """Tracks every container and volume created by this run so that cleanup removes those and nothing else."""

    def __init__(self) -> None:
        self.prefix = "synqoria-m40-drill-" + secrets.token_hex(4)
        self.password = secrets.token_urlsafe(24)
        self.containers: list[str] = []
        self.volumes: list[str] = []

    @staticmethod
    def docker(*args: str, stdin: bytes | None = None, check: bool = True) -> subprocess.CompletedProcess[bytes]:
        result = subprocess.run(["docker", *args], input=stdin, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        if check and result.returncode != 0:
            raise DrillFailed(f"docker_{args[0]}_failed: {result.stderr.decode(errors='replace')[-400:]}")
        return result

    def volume(self, suffix: str) -> str:
        name = f"{self.prefix}-{suffix}"
        self.docker("volume", "create", name)
        self.volumes.append(name)
        return name

    def start(self, suffix: str, mounts: list[str], *server_args: str) -> str:
        name = f"{self.prefix}-{suffix}"
        args = ["run", "-d", "--name", name, "-e", f"POSTGRES_PASSWORD={self.password}", "-e", f"POSTGRES_DB={DATABASE}",
                "-e", f"PGDATA={PGDATA}"]
        for mount in mounts:
            args += ["-v", mount]
        self.containers.append(name)
        self.docker(*args, IMAGE, *server_args)
        return name

    def sql(self, container: str, statement: str, check: bool = True) -> str:
        result = self.docker("exec", "-u", "postgres", container, "psql", "-X", "-A", "-t", "-v", "ON_ERROR_STOP=1",
                             "-U", "postgres", "-d", DATABASE, "-c", statement, check=check)
        return result.stdout.decode().strip()

    def running(self, container: str) -> bool:
        result = self.docker("inspect", "-f", "{{.State.Running}}", container, check=False)
        return result.stdout.decode().strip() == "true"

    def logs(self, container: str) -> str:
        result = self.docker("logs", container, check=False)
        return (result.stdout + result.stderr).decode(errors="replace")

    def wait_ready(self, container: str, seconds: int = 240) -> None:
        deadline = time.monotonic() + seconds
        while time.monotonic() < deadline:
            probe = self.docker("exec", "-u", "postgres", container, "psql", "-X", "-A", "-t", "-U", "postgres",
                                "-d", DATABASE, "-c", "SELECT 1", check=False)
            if probe.returncode == 0 and probe.stdout.decode().strip() == "1":
                return
            if not self.running(container):
                raise DrillFailed("postgres_exited: " + self.logs(container)[-600:])
            time.sleep(0.25)
        raise DrillFailed("postgres_not_ready")

    def cleanup(self) -> None:
        for container in self.containers:
            self.docker("rm", "-f", container, check=False)
        for volume in self.volumes:
            self.docker("volume", "rm", "-f", volume, check=False)


def load_recovery_volume(stack: Stack, base_tar: Path, wal_tar: bytes, target: str) -> tuple[str, str]:
    data, wal = stack.volume("recovery-" + secrets.token_hex(2)), stack.volume("wal-" + secrets.token_hex(2))
    stack.docker("run", "--rm", "-i", "-u", "root", "-v", f"{wal}:/wal", IMAGE, "sh", "-euc",
                 "tar -xf - -C /wal && chown -R postgres:postgres /wal", stdin=wal_tar)
    settings = (f"restore_command = 'cp /wal/%f %p'\nrecovery_target_time = '{target}'\n"
                "recovery_target_action = 'promote'\n")
    script = (f"mkdir -p {PGDATA} && tar -xf - -C {PGDATA} && touch {PGDATA}/recovery.signal && "
              f"printf %s \"$RECOVERY_SETTINGS\" >> {PGDATA}/postgresql.auto.conf && "
              f"chown -R postgres:postgres /var/lib/postgresql && chmod 700 {PGDATA}")
    stack.docker("run", "--rm", "-i", "-u", "root", "-e", f"RECOVERY_SETTINGS={settings}",
                 "-v", f"{data}:/var/lib/postgresql", IMAGE, "sh", "-euc", script, stdin=base_tar.read_bytes())
    return data, wal


def wal_archive(files: dict[str, Path]) -> bytes:
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w") as archive:
        for name, path in files.items():
            archive.add(path, arcname=name)
    return buffer.getvalue()


def expect_refused(action) -> bool:
    try:
        action()
    except (Rejected, KeyRecoveryRefused):
        return True
    return False


def run_drill(keys: KeyProvider, store: ObjectStore, rows: int, work: Path) -> dict[str, object]:
    stack = Stack()
    prefix = f"drill/{stack.prefix}"
    try:
        data_volume, staging = stack.volume("primary-data"), stack.volume("wal-staging")
        stack.docker("run", "--rm", "-u", "root", "-v", f"{staging}:/wal-staging", IMAGE, "chown", "postgres:postgres", "/wal-staging")
        primary = stack.start(
            "primary", [f"{data_volume}:/var/lib/postgresql", f"{staging}:/wal-staging"],
            "-c", "wal_level=replica", "-c", "archive_mode=on", "-c", "archive_timeout=2s",
            "-c", "archive_command=test ! -f /wal-staging/%f && cp %p /wal-staging/%f")
        stack.wait_ready(primary)
        if int(stack.sql(primary, "SHOW server_version_num")) < 180000:
            raise DrillFailed("postgres_18_required")
        stack.sql(primary, "CREATE TABLE public.m40_drill_probe(id bigint PRIMARY KEY, marker text NOT NULL)")
        stack.sql(primary, "INSERT INTO public.m40_drill_probe "
                           f"SELECT g,'synthetic-'||md5(g::text) FROM generate_series(1,{int(rows)}) g")

        started = time.monotonic()
        stack.docker("exec", "-u", "postgres", primary, "sh", "-euc",
                     "mkdir /tmp/base && pg_basebackup -U postgres -D /tmp/base -Ft -X fetch --checkpoint=fast --no-password")
        base_plain = work / "base.tar"
        with base_plain.open("wb") as out:
            subprocess.run(["docker", "exec", "-u", "postgres", primary, "cat", "/tmp/base/base.tar"], stdout=out, check=True)
        catalogue = {"base": seal_and_ship(keys, store, f"{prefix}/base/base.tar.enc", base_plain, work), "wal": []}
        base_plain.unlink()
        backup_seconds = time.monotonic() - started

        stack.sql(primary, f"INSERT INTO public.m40_drill_probe VALUES ({int(rows) + 1},'before-target')")
        expected = stack.sql(primary, DIGEST_SQL)
        target = stack.sql(primary, "SELECT to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS.US')||'+00'")
        time.sleep(1.5)
        stack.sql(primary, "DELETE FROM public.m40_drill_probe WHERE id % 2 = 0")
        stack.sql(primary, f"INSERT INTO public.m40_drill_probe VALUES ({int(rows) + 2},'after-target')")
        damaged = stack.sql(primary, DIGEST_SQL)
        if damaged == expected:
            raise DrillFailed("disaster_did_not_change_data")
        last_segment = stack.sql(primary, "SELECT pg_walfile_name(pg_switch_wal())")

        deadline = time.monotonic() + 120
        while time.monotonic() < deadline:
            if stack.docker("exec", primary, "test", "-f", f"/wal-staging/{last_segment}", check=False).returncode == 0:
                break
            time.sleep(0.5)
        else:
            raise DrillFailed("wal_segment_not_archived")
        failed = int(stack.sql(primary, "SELECT failed_count FROM pg_stat_archiver"))
        if failed != 0:
            raise DrillFailed(f"wal_archiver_failures: {failed}")

        names = stack.docker("exec", primary, "ls", "/wal-staging").stdout.decode().split()
        for name in names:
            plain = work / name
            with plain.open("wb") as out:
                subprocess.run(["docker", "exec", primary, "cat", f"/wal-staging/{name}"], stdout=out, check=True)
            catalogue["wal"].append(seal_and_ship(keys, store, f"{prefix}/wal/{name}.enc", plain, work))
            plain.unlink()
        if len(store.list(f"{prefix}/wal/")) != len(names) or not names:
            raise DrillFailed("wal_shipping_incomplete")

        # Disaster: the primary and every local copy are gone. Recovery may use only the store and the catalogue.
        stack.docker("rm", "-f", primary)
        stack.docker("volume", "rm", "-f", data_volume, staging)
        stack.containers.remove(primary)
        stack.volumes.remove(data_volume)
        stack.volumes.remove(staging)

        probe = catalogue["wal"][0]
        wrong_scope = dict(probe, objectId=str(uuid.uuid4()))
        tampered_name = f"{prefix}/tampered/segment.enc"
        copy = work / "tampered.enc"
        store.get(str(probe["name"]), copy)
        raw = bytearray(copy.read_bytes())
        raw[len(raw) // 2] ^= 0x01
        copy.write_bytes(bytes(raw))
        store.put(tampered_name, copy)
        copy.unlink()
        tampered = dict(probe, name=tampered_name)
        tamper_refused = expect_refused(lambda: fetch_and_open(keys, store, tampered, work / "t.out", work))
        relabelled = dict(tampered, cipherSha256=sha256_of_object(store, tampered_name, work))
        aead_refused = expect_refused(lambda: fetch_and_open(keys, store, relabelled, work / "t2.out", work))
        scope_refused = expect_refused(lambda: fetch_and_open(keys, store, wrong_scope, work / "t3.out", work))
        if not (tamper_refused and aead_refused and scope_refused):
            raise DrillFailed("tamper_or_scope_not_refused")

        restore_started = time.monotonic()
        restored_base = work / "restored-base.tar"
        fetch_and_open(keys, store, catalogue["base"], restored_base, work)
        wal_dir = work / "restored-wal"
        wal_dir.mkdir()
        wal_files: dict[str, Path] = {}
        for entry in catalogue["wal"]:
            name = str(entry["name"]).rsplit("/", 1)[1].removesuffix(".enc")
            fetch_and_open(keys, store, entry, wal_dir / name, work)
            wal_files[name] = wal_dir / name
        fetched_seconds = time.monotonic() - restore_started

        recovered_data, recovered_wal = load_recovery_volume(stack, restored_base, wal_archive(wal_files), target)
        restored = stack.start("restored", [f"{recovered_data}:/var/lib/postgresql", f"{recovered_wal}:/wal:ro"],
                               "-c", "archive_mode=off")
        stack.wait_ready(restored)
        deadline = time.monotonic() + 240
        while stack.sql(restored, "SELECT pg_is_in_recovery()") != "f":
            if time.monotonic() > deadline:
                raise DrillFailed("recovery_did_not_promote")
            time.sleep(0.25)
        restored_digest = stack.sql(restored, DIGEST_SQL)
        restore_seconds = time.monotonic() - restore_started
        if restored_digest != expected:
            raise DrillFailed("restored_content_differs_from_target")
        if stack.sql(restored, "SELECT count(*) FROM public.m40_drill_probe WHERE marker='after-target'") != "0":
            raise DrillFailed("post_target_commit_present")
        stack.sql(restored, f"INSERT INTO public.m40_drill_probe VALUES ({int(rows) + 3},'post-restore-write')")
        if stack.sql(restored, f"SELECT count(*) FROM public.m40_drill_probe WHERE id={int(rows) + 3}") != "1":
            raise DrillFailed("restored_cluster_not_writable")

        gap_data, gap_wal = load_recovery_volume(stack, restored_base, wal_archive({}), target)
        without_wal = stack.start("without-wal", [f"{gap_data}:/var/lib/postgresql", f"{gap_wal}:/wal:ro"],
                                  "-c", "archive_mode=off")
        deadline = time.monotonic() + 120
        while stack.running(without_wal) and time.monotonic() < deadline:
            time.sleep(0.5)
        logs = stack.logs(without_wal)
        if stack.running(without_wal) or "recovery ended before configured recovery target was reached" not in logs:
            raise DrillFailed("recovery_without_wal_was_not_refused")

        return {
            "scope": "synthetic drill on disposable containers; not an RPO/RTO for any hospital cell",
            "server_version_num": stack.sql(restored, "SHOW server_version_num"),
            "kms_provider": keys.name, "object_store": store.name, "synthetic_rows": int(rows),
            "wal_files_shipped": len(names), "archiver_failed_count": failed,
            "backup_seconds": round(backup_seconds, 3), "fetch_decrypt_seconds": round(fetched_seconds, 3),
            "restore_to_verified_seconds": round(restore_seconds, 3),
            "recovery_target_time": target, "restored_digest_equals_target": True,
            "post_target_commit_excluded": True, "restored_cluster_writable": True,
            "primary_and_volumes_destroyed_before_restore": True, "tampered_ciphertext_refused": True,
            "tampered_ciphertext_with_matching_digest_refused": True, "wrong_key_scope_refused": True,
            "recovery_without_wal_refused": True,
        }
    finally:
        stack.cleanup()


def sha256_of_object(store: ObjectStore, name: str, work: Path) -> str:
    path = work / "digest.probe"
    store.get(name, path)
    try:
        return sha256(path)
    finally:
        path.unlink(missing_ok=True)


def main() -> int:
    parser = argparse.ArgumentParser(description="M40 timed restore drill (synthetic, disposable containers)")
    parser.add_argument("--allow-local-test-providers", action="store_true")
    parser.add_argument("--rows", type=int, default=50000)
    parser.add_argument("--evidence", type=Path)
    args = parser.parse_args()
    try:
        keys = key_provider_from_env(os.environ, args.allow_local_test_providers)
        store = object_store_from_env(os.environ, args.allow_local_test_providers)
    except ConfigurationRefused as exc:
        print(f"M40_PITR_DRILL_REFUSED {exc}", file=sys.stderr)
        return 2
    work = Path(tempfile.mkdtemp(prefix="m40-drill-"))
    try:
        evidence = run_drill(keys, store, args.rows, work)
    except (DrillFailed, Rejected, KeyRecoveryRefused, subprocess.CalledProcessError) as exc:
        print(f"M40_PITR_DRILL_FAIL {type(exc).__name__}: {exc}", file=sys.stderr)
        return 1
    finally:
        shutil.rmtree(work, ignore_errors=True)
    text = json.dumps(evidence, indent=1, sort_keys=True)
    if args.evidence:
        args.evidence.write_text(text + "\n", encoding="utf-8")
    print(text)
    print("M40_PITR_DRILL_PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
