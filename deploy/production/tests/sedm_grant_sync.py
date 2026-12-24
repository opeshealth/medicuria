"""Render the M33 grant sync worker from the real production chart. No cluster is used."""
import argparse
from pathlib import Path
import subprocess
import sys
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[3]
CHART = ROOT / "deploy/production/chart/medicuria"
HELM = "helm"
NAME = "m33-grant-sync"
MAIN = "/app/services/identity/sync/workforce_grant_sync_main.mjs"


def render(*settings):
    args = [part for s in settings for part in ("--set", s)]
    return subprocess.run([HELM, "template", "sync", str(CHART), "-f", str(CHART / "ci/render-values.yaml"), *args],
                          capture_output=True, text=True, timeout=60)


def documents(*settings):
    result = render(*settings)
    if result.returncode:
        raise AssertionError(result.stderr)
    return [d for d in yaml.safe_load_all(result.stdout) if d]


def named(docs, kind, name=NAME):
    return [d for d in docs if d["kind"] == kind and d["metadata"]["name"] == name]


class GrantSyncChart(unittest.TestCase):
    def test_worker_runs_by_default_with_its_own_two_passwords(self):
        docs = documents()
        container = named(docs, "Deployment")[0]["spec"]["template"]["spec"]["containers"][0]
        env = {e["name"]: e["value"] for e in container["env"]}
        self.assertEqual(["node", MAIN, "run"], container["command"])
        self.assertEqual(["node", MAIN, "status"], container["livenessProbe"]["exec"]["command"])
        self.assertEqual(("15", "120"), (env["MEDICURIA_GRANT_SYNC_INTERVAL_SECONDS"], env["MEDICURIA_GRANT_SYNC_MAX_AGE_SECONDS"]))
        self.assertEqual("false", env["MEDICURIA_GRANT_SYNC_DEACTIVATE_NOT_IN_FEED"])
        self.assertEqual("db.render.invalid", env["MEDICURIA_GRANT_SYNC_FEED_HOST"])
        self.assertNotEqual(env["MEDICURIA_GRANT_SYNC_FEED_USER"], env["MEDICURIA_GRANT_SYNC_OPERATIONS_USER"])
        secret = named(docs, "ExternalSecret", "sync-" + NAME)[0]
        self.assertEqual({"render/only/grant-sync/feed-db-password", "render/only/grant-sync/operations-db-password", "render/only/shared/db-ca-pem"},
                         {i["remoteRef"]["key"] for i in secret["spec"]["data"]})
        self.assertNotIn("ingress", named(docs, "NetworkPolicy")[0]["spec"])
        provision = named(docs, "Job", "sync-db-provision")[0]["spec"]["template"]["spec"]["containers"][0]
        roles = next(e["value"] for e in provision["env"] if e["name"] == "MEDICURIA_HELPER_ROLES").split()
        self.assertIn("medicuria_operations_grant_sync", roles)

    def test_clinical_connection_is_optional_and_has_its_own_login(self):
        env = lambda docs: {e["name"]: e["value"] for e in named(docs, "Deployment")[0]["spec"]["template"]["spec"]["containers"][0]["env"]}
        self.assertNotIn("MEDICURIA_GRANT_SYNC_CLINICAL_HOST", env(documents()))
        docs = documents("grantSync.clinical.username=render_grant_closer")
        self.assertEqual(("medicuria_clinical", "render_grant_closer"),
                         (env(docs)["MEDICURIA_GRANT_SYNC_CLINICAL_DATABASE"], env(docs)["MEDICURIA_GRANT_SYNC_CLINICAL_USER"]))
        secret = named(docs, "ExternalSecret", "sync-" + NAME)[0]
        self.assertIn("render/only/grant-sync/clinical-db-password", {i["remoteRef"]["key"] for i in secret["spec"]["data"]})
        self.assertNotEqual(0, render("grantSync.clinical.username=render_grant_feed").returncode)

    def test_the_image_contains_the_worker(self):
        self.assertIn("services/identity/sync services/identity/sync", (ROOT / "apps/web/Dockerfile").read_text(encoding="utf-8"))
        self.assertTrue((ROOT / MAIN.removeprefix("/app/")).is_file())

    def test_off_or_without_operations_core_nothing_renders(self):
        for setting in ("grantSync.enabled=false", "services.operations-core.enabled=false"):
            self.assertEqual([], named(documents(setting), "Deployment"), setting)

    def test_fleet_placement_is_declared(self):
        docs = documents("deploymentProfile=distributed", "clinicalCore.cellPlacements=render-route=4")
        env = {e["name"]: e["value"] for e in named(docs, "Deployment")[0]["spec"]["template"]["spec"]["containers"][0]["env"]}
        self.assertEqual("render-route=4", env["MEDICURIA_CELL_PLACEMENTS"])

    def test_unsafe_or_missing_settings_refuse_to_render(self):
        for setting in ("grantSync.intervalSeconds=4", "grantSync.intervalSeconds=301", "grantSync.maxAgeSeconds=29", "grantSync.maxAgeSeconds=901",
                        "grantSync.feed.username=", "grantSync.feed.database=", "grantSync.operations.username=",
                        "grantSync.operations.username=render_grant_feed", "grantSync.password=x", "grantSync.deactivateRowsNotInFeed=maybe"):
            self.assertNotEqual(0, render(setting).returncode, setting)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--helm", required=True)
    HELM = parser.parse_args().helm
    unittest.main(argv=sys.argv[:1])
