#!/usr/bin/env python3
"""Run the existing production chart and safety policy with an explicit Helm binary.

This executes real Helm lint/template commands locally. It performs no cluster
installation and makes no runtime or hospital acceptance claim.
"""

import argparse
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[3]
CHART = ROOT / "deploy/production/chart/medicuria"
VALUES = CHART / "ci/render-values.yaml"
HELM = None


def invoke(*arguments):
    return subprocess.run([str(HELM), *arguments], cwd=ROOT, capture_output=True, text=True, timeout=60)


class ProductionChartSmokeTest(unittest.TestCase):
    def test_existing_chart_lints(self):
        result = invoke("lint", str(CHART), "--strict", "-f", str(VALUES))
        self.assertEqual(0, result.returncode, result.stdout + result.stderr)

    def test_existing_chart_renders_and_passes_its_security_policy(self):
        result = invoke("template", "sedm-smoke", str(CHART), "--namespace", "medicuria", "-f", str(VALUES))
        self.assertEqual(0, result.returncode, result.stderr)
        with tempfile.TemporaryDirectory() as directory:
            rendered = Path(directory) / "rendered.yaml"
            rendered.write_text(result.stdout, encoding="utf-8")
            policy = subprocess.run([sys.executable, str(CHART.parents[1] / "tests/check_chart.py"), str(rendered)], capture_output=True, text=True, timeout=30)
            self.assertEqual(0, policy.returncode, policy.stdout + policy.stderr)
            print(policy.stdout.strip())

    def test_missing_deployer_inputs_are_refused(self):
        result = invoke("template", "sedm-smoke", str(CHART))
        self.assertNotEqual(0, result.returncode)

    def test_nonproduction_key_custody_is_refused(self):
        result = invoke("template", "sedm-smoke", str(CHART), "-f", str(VALUES), "--set", "kms.provider=file-nonprod")
        self.assertNotEqual(0, result.returncode)

    def test_gated_module_activation_without_authority_is_refused(self):
        result = invoke("template", "sedm-smoke", str(CHART), "-f", str(VALUES), "--set", "gatedModules.M07.enabled=true")
        self.assertNotEqual(0, result.returncode)

    def test_unpinned_service_image_is_refused(self):
        result = invoke("template", "sedm-smoke", str(CHART), "-f", str(VALUES), "--set", "services.analytics-core.image.digest=latest")
        self.assertNotEqual(0, result.returncode)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--helm", type=Path, required=True)
    arguments = parser.parse_args()
    HELM = arguments.helm.resolve(strict=True)
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(ProductionChartSmokeTest)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    raise SystemExit(0 if result.wasSuccessful() else 1)
