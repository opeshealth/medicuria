"""The image list must cover every image slot of the production chart and never name a test-only Dockerfile."""
import json
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[3]
VALUES = ROOT / "deploy/production/chart/medicuria/values.yaml"
LIST = ROOT / "deploy/production/images/images.json"


def chart_image_slots():
    import yaml
    slots = []

    def walk(node, path):
        if isinstance(node, dict):
            if isinstance(node.get("image"), dict) and "digest" in node["image"]:
                slots.append(path)
            for key, value in node.items():
                walk(value, path + [key])
    walk(yaml.safe_load(VALUES.read_text(encoding="utf-8")), [])
    return [".".join(path) for path in slots]


class ProductionImageListTest(unittest.TestCase):
    def setUp(self):
        try:
            import yaml  # noqa: F401
        except ImportError:
            self.skipTest("PyYAML is required to read the chart values")
        self.images = json.loads(LIST.read_text(encoding="utf-8"))["images"]

    def test_every_chart_image_slot_has_exactly_one_entry(self):
        slots = sorted(chart_image_slots())
        listed = sorted(item["valuesPath"] for item in self.images)
        self.assertEqual(slots, listed)

    def test_build_inputs_exist_inside_the_repository(self):
        for item in self.images:
            for key in ("dockerfile", "context"):
                path = (ROOT / item[key]).resolve()
                self.assertTrue(path.exists() and ROOT in [path, *path.parents], f"{item['name']} {key}")
            self.assertTrue((ROOT / item["dockerfile"]).is_file(), item["name"])

    def test_the_synthetic_clinical_core_image_is_never_listed(self):
        clinical = [item for item in self.images if item["valuesPath"] == "clinicalCore"]
        self.assertEqual(["services/clinical-core/Dockerfile.production"], [item["dockerfile"] for item in clinical])
        for item in self.images:
            first_lines = (ROOT / item["dockerfile"]).read_text(encoding="utf-8").splitlines()[:5]
            self.assertFalse(any("TEST-ONLY" in line for line in first_lines), item["name"])

    def test_build_context_matches_what_each_dockerfile_declares(self):
        for item in self.images:
            first = (ROOT / item["dockerfile"]).read_text(encoding="utf-8").splitlines()[0]
            if "Build context is services/" in first:
                self.assertEqual("services", item["context"], item["name"])
            elif "Build context is this directory" in first:
                self.assertEqual(str(Path(item["dockerfile"]).parent).replace("\\", "/"), item["context"], item["name"])

    def test_every_base_image_is_pinned_by_digest(self):
        for item in self.images:
            for line in (ROOT / item["dockerfile"]).read_text(encoding="utf-8").splitlines():
                if line.startswith("FROM "):
                    self.assertRegex(line, r"@sha256:[0-9a-f]{64}", f"{item['name']}: {line}")

    def test_names_are_unique_and_safe(self):
        names = [item["name"] for item in self.images]
        self.assertEqual(len(names), len(set(names)))
        for name in names:
            self.assertRegex(name, r"^[a-z][a-z0-9-]{0,62}$")


if __name__ == "__main__":
    unittest.main()
