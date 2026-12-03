"""The M39 cell write fence has one source: every service migration, the clinical V145 rules, the epoch worker's database list and the chart must agree with it."""
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools/m39_cell_write_fence"))
import generate  # noqa: E402


class CellWriteFence(unittest.TestCase):
    def test_generated_files_and_clinical_rules_match_the_shared_source(self):
        self.assertEqual([], generate.problems())

    def test_the_management_plane_waits_for_every_fenced_database(self):
        java = generate.lf(ROOT / "services/cell-lifecycle-core/src/main/java/org/medicuria/fleet/CellFenceService.java")
        listed = re.findall(r'"([a-z-]+)"', re.search(r"DATABASES=List\.of\((.*?)\);", java, re.S).group(1))
        self.assertEqual(sorted([*generate.SERVICES, "clinical-core"]), listed)

    def test_the_chart_declares_the_placement_to_every_fenced_process(self):
        chart = ROOT / "deploy/production/chart/medicuria/templates"
        services = generate.lf(chart / "services.yaml")
        excluded = re.search(r'not \(has \$name \(list ([^)]*)\)\)', services).group(1)
        self.assertEqual({"cell-lifecycle-core", "reliability-core"}, set(re.findall(r'"([a-z-]+)"', excluded)))
        self.assertTrue(set(re.findall(r'"([a-z-]+)"', excluded)) <= set(generate.NOT_FENCED))
        for text in (services, generate.lf(chart / "workers.yaml")):
            self.assertEqual(1, text.count('include "medicuria.cellPlacementEnv"'))

    def test_every_connection_of_a_fenced_service_declares_the_placement(self):
        for service in generate.SERVICES:
            for path in (ROOT / "services" / service / "src/main/java").rglob("*.java"):
                text = generate.lf(path)
                for call in re.findall(r"DriverManager\.getConnection\([^;]*;", text):
                    self.assertIn("placements.connect(", call, path.name)
                if "new HikariDataSource(" in text:
                    self.assertIn("placements.options()", text, path.name)


if __name__ == "__main__":
    unittest.main()
