"""Parity of FacilityProfileApi and its records with the OpenAPI contract."""
import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
JAVA = ROOT / "services/operations-core/src/main/java/org/medicuria/operations"


class FacilityProfileContractTest(unittest.TestCase):
    def setUp(self):
        self.doc = json.loads((ROOT / "contracts/openapi/medicuria-operations-m29-facility-profile-v1.json").read_text(encoding="utf-8"))
        self.api = (JAVA / "FacilityProfileApi.java").read_text(encoding="utf-8")
        self.service = (JAVA / "FacilityProfileService.java").read_text(encoding="utf-8")

    def test_routes(self):
        java = {(m.lower(), "/api/v1/operations/M29" + p) for m, p in re.findall(r'@(Get|Put|Post|Delete|Patch)Mapping\("([^"]+)"\)', self.api)}
        self.assertEqual(java, {(m, p) for p, ops in self.doc["paths"].items() for m in ops})
        self.assertEqual(len(java), self.api.count("admission.requireAuthoritativeGrant(jwt)"))

    def test_records(self):
        for name in ("Values", "Profile", "Change", "ChangeRequest"):
            fields = re.search(r"public record %s\(([^)]*)\)" % name, self.service).group(1)
            self.assertEqual([f.split()[-1] for f in fields.split(",")], list(self.doc["components"]["schemas"][name]["properties"]), name)

    def test_current_answer_adds_the_live_time_zone(self):
        fields = re.search(r"public record View\(([^)]*)\)", self.api).group(1)
        schemas = self.doc["components"]["schemas"]
        self.assertEqual([x.split()[-1] for x in fields.split(",")], list(schemas["Profile"]["properties"]) + list(schemas["CurrentProfile"]["allOf"][1]["properties"]))

    def test_permissions_and_limits(self):
        self.assertIn('actor.require("m29:settings_manage")', self.service)
        self.assertIn('actor.require("m29:read")', self.service)
        self.assertIn("MAX_LOGO_BASE64=24000", self.service)


if __name__ == "__main__":
    unittest.main()
