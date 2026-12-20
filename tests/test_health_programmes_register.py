"""The programme register check passes on the real register and refuses the mistakes it exists for."""
import copy
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import verify_health_programmes as check  # noqa: E402

REG = json.loads(check.REGISTER.read_text(encoding="utf-8"))


class HealthProgrammesRegister(unittest.TestCase):
    def refused(self, change, text):
        reg = copy.deepcopy(REG)
        change(reg)
        self.assertTrue(any(text in p for p in check.problems(reg)), text)

    def test_real_register_passes(self):
        self.assertEqual(check.problems(REG), [])

    def test_mistakes_are_refused(self):
        self.refused(lambda r: r["pages"].pop(), "exactly once")
        self.refused(lambda r: r["gates"].update(G2="closed"), "must stay open")
        self.refused(lambda r: r["pages"][2]["tables"].append("second_lab_results"), "was not found")
        self.refused(lambda r: r["pages"][2]["apis"].append("GET /api/v1/clinical/lab/invented-path"), "was not found")
        self.refused(lambda r: r["pages"][2]["existingScreens"].append("M11-S99"), "unknown canonical screen")
        self.refused(lambda r: r["pages"][2].update(route="/workforce/clinical/M11-S02"), "route /workforce/clinical/M11-S02 is not under /workforce/programmes/malaria/")
        self.refused(lambda r: r["pages"][2].update(missing=""), "the missing text is empty")
        self.refused(lambda r: r["workflows"].pop(), "once, in order")


if __name__ == "__main__":
    unittest.main()
