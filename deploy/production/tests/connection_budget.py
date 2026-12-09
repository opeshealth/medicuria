"""Connection budget preflight of the production chart (independent review 2026-12-09 report 04 C1).

The install refuses to render when the pools of every enabled deployment, with one extra pod each for a rolling update, exceed budgetPercent of
the database's usable connections; each Spring service gets its pool size from the chart. Run: python connection_budget.py --helm <helm>
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[3]
CHART = ROOT / "deploy/production/chart/medicuria"
HELM = "helm"


def render(values):
    with tempfile.TemporaryDirectory() as td:
        override = Path(td) / "values.json"
        override.write_text(json.dumps(values), encoding="utf-8")
        return subprocess.run([HELM, "template", "commission", str(CHART), "-f", str(CHART / "ci/render-values.yaml"), "-f", str(override)],
                              capture_output=True, text=True, timeout=60)


def env_of(docs, name):
    dep = next(d for d in docs if d and d["kind"] == "Deployment" and d["metadata"]["name"] == name)
    return {e["name"]: e.get("value") for e in dep["spec"]["template"]["spec"]["containers"][0]["env"]}


class ConnectionBudget(unittest.TestCase):
    def test_pool_sizes_reach_the_services(self):
        result = render({"services": {"audit-core": {"dbPoolSize": 5}}})
        self.assertEqual(result.returncode, 0, result.stderr)
        docs = list(yaml.safe_load_all(result.stdout))
        self.assertEqual(env_of(docs, "audit-core")["SPRING_DATASOURCE_HIKARI_MAXIMUM_POOL_SIZE"], "5")
        self.assertEqual(env_of(docs, "analytics-core")["SPRING_DATASOURCE_HIKARI_MAXIMUM_POOL_SIZE"], "8")
        self.assertEqual(env_of(docs, "clinical-core")["MEDICURIA_DB_POOL_SIZE"], "16")

    def test_an_over_subscribed_database_refuses_to_install(self):
        result = render({"database": {"maxConnections": 100}})
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("connection budget exceeded", result.stderr)

    def test_the_database_limit_is_required(self):
        result = render({"database": {"maxConnections": None}})
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("database.maxConnections", result.stderr)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--helm", default="helm")
    args, rest = parser.parse_known_args()
    HELM = args.helm
    unittest.main(argv=[__file__, *rest])
