#!/usr/bin/env python3
"""Render the M40 logical backup settings of reliability-core from the real production chart. No cluster is used.

Checks the targets ConfigMap, the ExternalSecret of the backup logins and facility keys, the archive claim, the migrations copy from the
pinned migrator image, and that incomplete or unsafe values refuse to render. Render-only values; nothing is deployed or accepted.
"""
import argparse
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[3]
CHART = ROOT / "deploy/production/chart/medicuria"
VALUES = CHART / "ci/render-values.yaml"
HELM = "helm"
FACILITY = "00000000-0000-4000-8000-000000000000"
ENABLED = {
    "reliabilityBackup": {
        "enabled": True,
        "archiveClaim": "render-backup-archive",
        "readerUser": "render_backup_reader",
        "restoreUser": "render_backup_restore",
        "keys": [{"facilityId": FACILITY, "keyRef": "render-1"}],
        "targets": [
            {"name": "reliability", "schema": "medicuria_reliability", "service": "reliability-core", "database": "reliability", "restoreDatabase": "restore_reliability"},
            {"name": "clinical", "schema": "public", "service": "clinical-core", "database": "clinical", "restoreDatabase": "restore_clinical"},
        ],
    }
}


def render(values=None, *settings):
    with tempfile.TemporaryDirectory() as directory:
        extra = []
        if values is not None:
            path = Path(directory) / "backup.yaml"
            path.write_text(yaml.safe_dump(values), encoding="utf-8")
            extra = ["-f", str(path)]
        args = [part for s in settings for part in ("--set", s)]
        return subprocess.run([str(HELM), "template", "rel", str(CHART), "-n", "medicuria", "-f", str(VALUES), *extra, *args],
                              cwd=ROOT, capture_output=True, text=True, timeout=60)


def documents(values=None, *settings):
    result = render(values, *settings)
    if result.returncode:
        raise AssertionError(result.stderr)
    return [d for d in yaml.safe_load_all(result.stdout) if d], result.stdout


def one(docs, kind, name):
    found = [d for d in docs if d["kind"] == kind and d["metadata"]["name"] == name]
    if len(found) != 1:
        raise AssertionError(f"{kind}/{name}: {len(found)} rendered")
    return found[0]


def with_backup(**changes):
    values = yaml.safe_load(yaml.safe_dump(ENABLED))
    values["reliabilityBackup"].update(changes)
    return values


class ReliabilityBackupChart(unittest.TestCase):
    def test_off_by_default(self):
        docs, text = documents()
        self.assertNotIn("reliability-backup", text)
        pod = one(docs, "Deployment", "reliability-core")["spec"]["template"]["spec"]
        self.assertNotIn("initContainers", pod)
        env = {e["name"] for e in pod["containers"][0]["env"]}
        self.assertFalse({"SPRING_CONFIG_ADDITIONAL_LOCATION", "MEDICURIA_RELIABILITY_BACKUP_ARCHIVE_DIR"} & env)

    def test_targets_keys_archive_and_migrations_render_and_pass_the_chart_policy(self):
        docs, text = documents(ENABLED)
        targets = yaml.safe_load(one(docs, "ConfigMap", "rel-reliability-backup-targets")["data"]["targets.yml"])["medicuria"]["reliability"]["backup"]["targets"]
        self.assertEqual(["reliability", "clinical"], [t["name"] for t in targets])
        for t in targets:
            self.assertTrue(t["jdbc-url"].endswith("?sslmode=verify-full&sslrootcert=/run/medicuria/trust/db-ca.pem&logServerErrorDetail=false"), t)
            self.assertNotEqual(t["jdbc-url"], t["restore-jdbc-url"])
            self.assertEqual(("render_backup_reader", "backup-reader-password", "render_backup_restore", "backup-restore-password"),
                             (t["reader-user"], t["reader-secret-ref"], t["restore-user"], t["restore-secret-ref"]))
        self.assertIn("/medicuria_restore_clinical?", targets[1]["restore-jdbc-url"])
        self.assertEqual("/run/medicuria/backup-migrations/clinical-core", targets[1]["migrations-dir"])

        secret = one(docs, "ExternalSecret", "rel-reliability-backup")["spec"]
        entries = {d["secretKey"]: d["remoteRef"]["key"] for d in secret["data"]}
        self.assertEqual({
            "backup-reader-password": "render/only/reliability-core/backup-reader-password",
            "backup-restore-password": "render/only/reliability-core/backup-restore-password",
            f"{FACILITY}.render-1": f"render/only/reliability-core/backup-keys/{FACILITY}/render-1",
        }, entries)

        pod = one(docs, "Deployment", "reliability-core")["spec"]["template"]["spec"]
        container = pod["containers"][0]
        env = {e["name"]: e.get("value") for e in container["env"]}
        self.assertEqual("file:/etc/medicuria/backup/targets.yml", env["SPRING_CONFIG_ADDITIONAL_LOCATION"])
        self.assertEqual("/var/lib/medicuria/backups", env["MEDICURIA_RELIABILITY_BACKUP_ARCHIVE_DIR"])
        self.assertEqual("/run/medicuria/backup", env["MEDICURIA_RELIABILITY_BACKUP_SECRETS_DIR"])
        mounts = {m["name"]: m for m in container["volumeMounts"]}
        self.assertTrue(mounts["backup-secrets"]["readOnly"] and mounts["backup-targets"]["readOnly"] and mounts["backup-migrations"]["readOnly"])
        self.assertNotIn("readOnly", mounts["backup-archive"])
        volumes = {v["name"]: v for v in pod["volumes"]}
        self.assertEqual({"secretName": "rel-reliability-backup", "defaultMode": 0o400}, volumes["backup-secrets"]["secret"])
        self.assertEqual("render-backup-archive", volumes["backup-archive"]["persistentVolumeClaim"]["claimName"])
        init = pod["initContainers"][0]
        self.assertIn("render.invalid/migrator@sha256:", init["image"])
        self.assertIn("for d in clinical-core reliability-core;", init["command"][2])
        self.assertIs(True, init["securityContext"]["readOnlyRootFilesystem"])

        with tempfile.TemporaryDirectory() as directory:
            rendered = Path(directory) / "rendered.yaml"
            rendered.write_text(text, encoding="utf-8")
            policy = subprocess.run([sys.executable, str(ROOT / "deploy/production/tests/check_chart.py"), str(rendered)], capture_output=True, text=True, timeout=30)
            self.assertEqual(0, policy.returncode, policy.stdout + policy.stderr)

    def test_incomplete_or_unsafe_values_refuse_to_render(self):
        two = ENABLED["reliabilityBackup"]["targets"]
        cases = {
            "no archive claim": with_backup(archiveClaim=""),
            "no reader": with_backup(readerUser=""),
            "no keys": with_backup(keys=[]),
            "no targets": with_backup(targets=[]),
            "one login for both roles": with_backup(restoreUser="render_backup_reader"),
            "duplicate target name": with_backup(targets=[two[0], dict(two[1], name="reliability")]),
            "shared restore database": with_backup(targets=[two[0], dict(two[1], restoreDatabase="restore_reliability")]),
            "restore into a backed-up database": with_backup(targets=[two[0], dict(two[1], restoreDatabase="reliability")]),
            "key reference outside the pattern": with_backup(keys=[{"facilityId": FACILITY, "keyRef": "../x"}]),
            "facility that is not a UUID": with_backup(keys=[{"facilityId": "hospital-a", "keyRef": "render-1"}]),
            "schema name with a quote": with_backup(targets=[dict(two[0], schema='x"; DROP')]),
            "unknown setting": with_backup(password="inline"),
        }
        for label, values in cases.items():
            with self.subTest(label):
                self.assertNotEqual(0, render(values).returncode, label)
        self.assertNotEqual(0, render(ENABLED, "services.reliability-core.enabled=false").returncode)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--helm", type=Path, required=True)
    arguments = parser.parse_args()
    HELM = arguments.helm.resolve(strict=True)
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(ReliabilityBackupChart)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    raise SystemExit(0 if result.wasSuccessful() else 1)
