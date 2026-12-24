#!/usr/bin/env python3
"""M40 timed restore drill on disposable PostgreSQL 18.6 containers with synthetic data.

Flow: WAL archiving primary -> physical base backup -> commit before target -> accidental delete after target ->
encrypt and ship base and WAL through the configured KMS and object store -> destroy primary and its volume ->
fetch, verify, decrypt -> PITR with promotion -> prove content equals the target state and the cluster is writable.
Negative checks: a tampered object and a wrong key scope are refused, and recovery without WAL does not open.

Measured seconds describe this synthetic dataset and machine only; they are not an RPO/RTO for any hospital cell.
Only containers and volumes created by this run are touched.

Usage: MEDICURIA_M40_KMS_PROVIDER=local-test MEDICURIA_M40_OBJECT_STORE=local-test MEDICURIA_M40_LOCAL_TEST_ROOT=<dir> \
  python -m tools.m40_pitr_drill --allow-local-test-providers --evidence evidence.json
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import re
import secrets
import subprocess
import sys
import tarfile
import tempfile
import time
import uuid
from pathlib import Path
from typing import BinaryIO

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


RUN_LABEL = "org.medicuria.m40.recovery-run"
DRILL_TIMEOUT = 20 * 60
CLEANUP_TIMEOUT = 30


class Stack:
    """Tracks every container and volume created by this run so that cleanup removes those and nothing else."""

    def __init__(self, run_id: str | None = None) -> None:
        self.run_id = uuid.uuid4().hex if run_id is None else run_id
        if not re.fullmatch(r"[0-9a-f]{32}", self.run_id):
            raise DrillFailed("invalid_run_id")
        self.prefix = f"medicuria-m40-drill-{self.run_id}"
        self.label = f"{RUN_LABEL}={self.run_id}"
        self.password = secrets.token_urlsafe(24)
        self.deadline = time.monotonic() + DRILL_TIMEOUT
        self.cleanup_state = "not_needed"
        self.creation_timed_out = False

    def docker(self, *args: str, stdin: BinaryIO | None = None, stdout=subprocess.PIPE,
               check: bool = True, timeout: float = 30) -> subprocess.CompletedProcess[bytes]:
        remaining = min(timeout, self.deadline - time.monotonic())
        if remaining <= 0:
            raise DrillFailed("docker_deadline_reached")
        try:
            result = subprocess.run(["docker", *args], stdin=stdin, stdout=stdout, stderr=subprocess.PIPE,
                                    timeout=remaining)
        except subprocess.TimeoutExpired:
            if args[0] == "run" or args[:2] == ("volume", "create"):
                self.creation_timed_out = True
            raise DrillFailed(f"docker_{args[0]}_timed_out") from None
        except OSError:
            raise DrillFailed("docker_cli_unavailable") from None
        if check and result.returncode != 0:
            # CLI errors can include arguments or environmental credentials.
            raise DrillFailed(f"docker_{args[0]}_exit_{result.returncode}")
        return result

    def volume(self, suffix: str) -> str:
        name = f"{self.prefix}-{suffix}"
        self.cleanup_state = "unverified"
        self.docker("volume", "create", "--label", self.label, name)
        # Docker returns success when a volume with this name already exists.
        actual = self.docker("volume", "inspect", "--format", '{{index .Labels "' + RUN_LABEL + '"}}', name)
        if actual.stdout.decode().strip() != self.run_id:
            raise DrillFailed("volume_ownership_mismatch")
        return name

    def run(self, name: str, *args: str, stdin: BinaryIO | None = None) -> subprocess.CompletedProcess[bytes]:
        self.cleanup_state = "unverified"
        return self.docker("run", "--name", f"{self.prefix}-{name}", "--label", self.label,
                           "--network", "none", *args, stdin=stdin, timeout=180)

    def start(self, suffix: str, mounts: list[str], *server_args: str) -> str:
        args = ["-d", "-e", f"POSTGRES_PASSWORD={self.password}", "-e", f"POSTGRES_DB={DATABASE}",
                "-e", f"PGDATA={PGDATA}"]
        for mount in mounts:
            args += ["-v", mount]
        result = self.run(suffix, *args, IMAGE, *server_args)
        container = result.stdout.decode().strip()
        if not re.fullmatch(r"[0-9a-f]{64}", container):
            raise DrillFailed("container_id_unavailable")
        return container

    def sql(self, container: str, statement: str, check: bool = True) -> str:
        result = self.docker("exec", "-u", "postgres", container, "psql", "-X", "-A", "-t", "-v", "ON_ERROR_STOP=1",
                             "-U", "postgres", "-d", DATABASE, "-c", statement, check=check)
        return result.stdout.decode().strip()

    def running(self, container: str) -> bool:
        result = self.docker("inspect", "-f", "{{.State.Running}}", container)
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

    def resources(self) -> tuple[list[str], list[str]]:
        selection = ["--filter", "label=" + self.label]
        containers = self.docker("ps", "-a", "--no-trunc", *selection, "--format", "{{.ID}} {{.Names}}")
        volumes = self.docker("volume", "ls", *selection, "--format", "{{.Name}}")
        ids = []
        for line in containers.stdout.decode().splitlines():
            parts = line.split()
            if (len(parts) != 2 or not re.fullmatch(r"[0-9a-f]{64}", parts[0])
                    or not parts[1].startswith(self.prefix + "-")):
                raise DrillFailed("unexpected_container_in_cleanup")
            ids.append(parts[0])
        names = volumes.stdout.decode().splitlines()
        if any(not name.startswith(self.prefix + "-") for name in names):
            raise DrillFailed("unexpected_volume_in_cleanup")
        return ids, names

    def cleanup(self) -> None:
        self.cleanup_state = "unverified"
        self.deadline = time.monotonic() + CLEANUP_TIMEOUT
        ids, names = self.resources()
        if ids:
            self.docker("rm", "--force", "--volumes", *ids)
        if names:
            self.docker("volume", "rm", *names)
        if any(self.resources()):
            raise DrillFailed("resources_remaining")
        # The daemon may complete a create request after its client has timed out.
        if self.creation_timed_out:
            raise DrillFailed("reinspect_after_timed_out_create")
        self.cleanup_state = "verified"


def load_recovery_volume(stack: Stack, base_tar: Path, wal_files: dict[str, Path], target: str) -> tuple[str, str]:
    data, wal = stack.volume("recovery-" + secrets.token_hex(2)), stack.volume("wal-" + secrets.token_hex(2))
    with tempfile.TemporaryFile(dir=base_tar.parent) as wal_tar:
        with tarfile.open(fileobj=wal_tar, mode="w") as archive:
            for name, segment in wal_files.items():
                archive.add(segment, arcname=name)
        wal_tar.seek(0)
        stack.run("load-wal-" + secrets.token_hex(4), "--rm", "-i", "-u", "root", "-v", f"{wal}:/wal",
                  IMAGE, "sh", "-euc", "tar -xf - -C /wal && chown -R postgres:postgres /wal", stdin=wal_tar)
    settings = (f"restore_command = 'cp /wal/%f %p'\nrecovery_target_time = '{target}'\n"
                "recovery_target_action = 'promote'\n")
    script = (f"mkdir -p {PGDATA} && tar -xf - -C {PGDATA} && touch {PGDATA}/recovery.signal && "
              f"printf %s \"$RECOVERY_SETTINGS\" >> {PGDATA}/postgresql.auto.conf && "
              f"chown -R postgres:postgres /var/lib/postgresql && chmod 700 {PGDATA}")
    with base_tar.open("rb") as base:
        stack.run("load-base-" + secrets.token_hex(4), "--rm", "-i", "-u", "root", "-e", f"RECOVERY_SETTINGS={settings}",
                  "-v", f"{data}:/var/lib/postgresql", IMAGE, "sh", "-euc", script, stdin=base)
    return data, wal


def expect_refused(action) -> bool:
    try:
        action()
    except (Rejected, KeyRecoveryRefused):
        return True
    return False


# Restore drill in throw-away containers: back up, damage the data, restore to a moment before, compare and measure the time.
def run_drill(keys: KeyProvider, store: ObjectStore, rows: int, work: Path, stack: Stack | None = None) -> dict[str, object]:
    if stack is None:
        stack = Stack()
    prefix = f"drill/{stack.prefix}"
    try:
        data_volume, staging = stack.volume("primary-data"), stack.volume("wal-staging")
        stack.run("prepare-wal", "--rm", "-u", "root", "-v", f"{staging}:/wal-staging", IMAGE, "chown", "postgres:postgres", "/wal-staging")
        primary = stack.start(
            "primary", [f"{data_volume}:/var/lib/postgresql", f"{staging}:/wal-staging"],
            "-c", "wal_level=replica", "-c", "archive_mode=on", "-c", "archive_timeout=2s",
            "-c", "archive_command=test ! -f /wal-staging/%f && cp %p /wal-staging/%f")
        stack.wait_ready(primary)
        if stack.sql(primary, "SHOW server_version_num") != "180006":
            raise DrillFailed("postgres_18_6_required")
        stack.sql(primary, "CREATE TABLE public.m40_drill_probe(id bigint PRIMARY KEY, marker text NOT NULL)")
        stack.sql(primary, "INSERT INTO public.m40_drill_probe "
                           f"SELECT g,'synthetic-'||md5(g::text) FROM generate_series(1,{int(rows)}) g")

        started = time.monotonic()
        stack.docker("exec", "-u", "postgres", primary, "sh", "-euc",
                     "mkdir /tmp/base && pg_basebackup -U postgres -D /tmp/base -Ft -X fetch --checkpoint=fast --no-password", timeout=180)
        base_plain = work / "base.tar"
        with base_plain.open("wb") as out:
            stack.docker("exec", "-u", "postgres", primary, "cat", "/tmp/base/base.tar", stdout=out, timeout=180)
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
                stack.docker("exec", primary, "cat", f"/wal-staging/{name}", stdout=out, timeout=180)
            catalogue["wal"].append(seal_and_ship(keys, store, f"{prefix}/wal/{name}.enc", plain, work))
            plain.unlink()
        if len(store.list(f"{prefix}/wal/")) != len(names) or not names:
            raise DrillFailed("wal_shipping_incomplete")

        # Disaster: the primary and every local copy are gone. Recovery may use only the store and the catalogue.
        stack.docker("rm", "--force", "--volumes", primary)
        stack.docker("volume", "rm", data_volume, staging)

        probe = catalogue["wal"][0]
        wrong_scope = dict(probe, objectId=str(uuid.uuid4()))
        tampered_name = f"{prefix}/tampered/segment.enc"
        copy = work / "tampered.enc"
        store.get(str(probe["name"]), copy)
        with copy.open("r+b") as payload:
            midpoint = copy.stat().st_size // 2
            payload.seek(midpoint)
            byte = payload.read(1)
            payload.seek(midpoint)
            payload.write(bytes([byte[0] ^ 0x01]))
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

        recovered_data, recovered_wal = load_recovery_volume(stack, restored_base, wal_files, target)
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

        gap_data, gap_wal = load_recovery_volume(stack, restored_base, {}, target)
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
        if stack.cleanup_state == "unverified":
            already_failed = sys.exc_info()[0] is not None
            try:
                stack.cleanup()
            except DrillFailed as exc:
                print(f"M40_PITR_CLEANUP_UNVERIFIED run={stack.run_id} reason={exc}", file=sys.stderr, flush=True)
                if not already_failed:
                    raise


def sha256_of_object(store: ObjectStore, name: str, work: Path) -> str:
    path = work / "digest.probe"
    store.get(name, path)
    try:
        return sha256(path)
    finally:
        path.unlink(missing_ok=True)


def posix_files_supported() -> bool:
    return all(hasattr(os, name) for name in ("O_NOFOLLOW", "O_DIRECTORY", "fchmod"))


def publish_evidence(path: Path, text: str) -> None:
    # Replace a previous receipt atomically; interruption must never leave an old PASS for this run.
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as out:
            temporary = Path(out.name)
            out.write(text + "\n")
            out.flush()
            os.fsync(out.fileno())
        os.replace(temporary, path)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def main() -> int:
    parser = argparse.ArgumentParser(description="M40 timed restore drill (synthetic, disposable containers)")
    parser.add_argument("--allow-local-test-providers", action="store_true")
    parser.add_argument("--rows", type=int, default=50000)
    parser.add_argument("--evidence", type=Path)
    parser.add_argument("--cleanup-run", metavar="RUN_ID", help="Retry cleanup of one labelled synthetic run")
    args = parser.parse_args()
    if args.cleanup_run is not None:
        try:
            stack = Stack(args.cleanup_run)
            stack.cleanup()
        except DrillFailed as exc:
            print(f"M40_PITR_CLEANUP_UNVERIFIED reason={exc}", file=sys.stderr)
            return 1
        print(f"M40_PITR_CLEANUP_VERIFIED run={stack.run_id}")
        return 0

    stack = Stack()
    print(f"M40_PITR_DRILL_START run={stack.run_id}", file=sys.stderr, flush=True)
    evidence = {}
    if args.evidence:
        try:
            publish_evidence(args.evidence, json.dumps({"status": "RUNNING", "run_id": stack.run_id, "cleanup": "unverified"}))
        except OSError:
            print("M40_PITR_DRILL_REFUSED evidence_unwritable", file=sys.stderr)
            return 2
    try:
        if not posix_files_supported():
            raise ConfigurationRefused("posix_trusted_files_required")
        if args.rows < 1:
            raise ConfigurationRefused("positive_row_count_required")
        keys = key_provider_from_env(os.environ, args.allow_local_test_providers)
        store = object_store_from_env(os.environ, args.allow_local_test_providers)
        stack.docker("version", "--format", "{{.Server.Version}}", timeout=8)
        with tempfile.TemporaryDirectory(prefix="m40-drill-") as directory:
            evidence = run_drill(keys, store, args.rows, Path(directory), stack)
        status, code = "PASS", 0
    except ConfigurationRefused as exc:
        status, code = "REFUSED", 2
        evidence["reason"] = str(exc)
    except (DrillFailed, Rejected, KeyRecoveryRefused) as exc:
        status, code = "FAIL", 1
        evidence["reason"] = str(exc)
    except KeyboardInterrupt:
        status, code = "INTERRUPTED", 130
        evidence["reason"] = "operator_interrupted"
    except OSError:
        status, code = "FAIL", 1
        evidence["reason"] = "operating_system_error"
    evidence.update(status=status, run_id=stack.run_id, cleanup=stack.cleanup_state)
    text = json.dumps(evidence, indent=1, sort_keys=True)
    if args.evidence:
        try:
            publish_evidence(args.evidence, text)
        except OSError:
            print("M40_PITR_DRILL_FAIL evidence_unwritable", file=sys.stderr)
            return 1
    print(text)
    print(f"M40_PITR_DRILL_{status}", file=sys.stdout if code == 0 else sys.stderr)
    return code


if __name__ == "__main__":
    raise SystemExit(main())
