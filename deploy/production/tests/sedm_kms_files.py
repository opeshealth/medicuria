"""Render real Helm templates for file-only KMS credentials; no cluster access."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[3]
HELM = "helm"


class KmsFileMountTests(unittest.TestCase):
    def render(self, files: list[dict], settings: list[dict] | None = None):
        values = {"kms": {"providerFiles": files, "providerSettings": settings or []}}
        with tempfile.TemporaryDirectory(prefix="sedm-kms-chart-") as directory:
            override = Path(directory) / "values.json"
            override.write_text(json.dumps(values), encoding="utf-8")
            return subprocess.run(
                [HELM, "template", "sedm", str(ROOT / "deploy/production/chart/medicuria"),
                 "-f", str(ROOT / "deploy/production/chart/medicuria/ci/render-values.yaml"),
                 "-f", str(override)], capture_output=True, text=True, timeout=60,
            )

    def test_projected_file_is_read_only_scoped_and_external(self):
        result = self.render([{"name": "MEDICURIA_KMS_TRANSIT_TOKEN_FILE", "fileName": "transit-token"},
                              {"name": "MEDICURIA_KMS_TRANSIT_CLIENT_KEYSTORE_FILE", "fileName": "client-keystore", "binary": True}])
        self.assertEqual(result.returncode, 0, result.stderr)
        documents = list(yaml.safe_load_all(result.stdout))
        deployment = next(item for item in documents if item.get("kind") == "Deployment" and item["metadata"]["name"].endswith("clinical-core"))
        pod = deployment["spec"]["template"]["spec"]
        container = pod["containers"][0]
        environment = {entry["name"]: entry for entry in container["env"]}
        self.assertEqual(environment["MEDICURIA_KMS_TRANSIT_TOKEN_FILE"]["value"], "/run/medicuria/kms/transit-token")
        mount = next(item for item in container["volumeMounts"] if item["name"] == "kms-provider-files")
        self.assertTrue(mount["readOnly"])
        self.assertNotIn("subPath", mount)
        volume = next(item for item in pod["volumes"] if item["name"] == "kms-provider-files")
        self.assertEqual(volume["secret"]["defaultMode"], 0o440)
        external = next(item for item in documents if item.get("kind") == "ExternalSecret" and item["metadata"]["name"].endswith("clinical-core"))
        references = {entry["secretKey"]: entry["remoteRef"] for entry in external["spec"]["data"]}
        self.assertTrue(references["kms-file-transit-token"]["key"].endswith("clinical-core/kms/medicuria_kms_transit_token_file"))
        self.assertEqual(references["kms-file-client-keystore"]["decodingStrategy"], "Base64")

    def test_traversal_and_environment_aliases_are_refused(self):
        cases = [
            ([{"name": "MEDICURIA_KMS_TOKEN_FILE", "fileName": "../escape"}], []),
            ([{"name": "MEDICURIA_KMS_TOKEN_FILE", "fileName": "token"}, {"name": "MEDICURIA_KMS_OTHER_FILE", "fileName": "token"}], []),
            ([{"name": "MEDICURIA_KMS_TOKEN_FILE", "fileName": "token"}], [{"name": "MEDICURIA_KMS_TOKEN_FILE", "value": "ambiguous"}]),
            ([{"name": "JAVA_OPTS", "fileName": "token"}], []),
        ]
        for files, settings in cases:
            with self.subTest(files=files):
                self.assertNotEqual(self.render(files, settings).returncode, 0)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--helm", default="helm")
    args, remainder = parser.parse_known_args()
    HELM = args.helm
    unittest.main(argv=[__file__, *remainder])
