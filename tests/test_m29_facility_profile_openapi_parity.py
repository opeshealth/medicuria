"""Parity of FacilityProfileApi, FacilityDisplayApi and their records with the OpenAPI contract."""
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
        self.display = (JAVA / "FacilityDisplayApi.java").read_text(encoding="utf-8")
        self.membership = (JAVA / "FacilityMembership.java").read_text(encoding="utf-8")

    def test_routes(self):
        java = {(m.lower(), "/api/v1/operations/M29" + p) for m, p in re.findall(r'@(Get|Put|Post|Delete|Patch)Mapping\("([^"]+)"\)', self.api)}
        shown = {(m.lower(), "/api/v1/operations/M29" + p) for m, p in re.findall(r'@(Get|Put|Post|Delete|Patch)Mapping\("([^"]+)"\)', self.display)}
        self.assertEqual(java | shown, {(m, p) for p, ops in self.doc["paths"].items() for m in ops})
        self.assertEqual(len(java), self.api.count("admission.requireAuthoritativeGrant(jwt)"))
        self.assertEqual(shown, {("get", "/api/v1/operations/M29/facility-profile/display")})
        for (m, p) in java | shown:
            controller = "FacilityDisplayApi" if (m, p) in shown else "FacilityProfileApi"
            self.assertEqual(self.doc["paths"][p][m]["x-java-controller"], controller, p)

    def test_display_route_is_read_only_scoped_by_the_token_and_carries_no_permission(self):
        self.assertEqual(self.display.count("FacilityMembership.fromVerifiedJwt(jwt)"), 1)
        for forbidden in ("requireAuthoritativeGrant", "@RequestParam", "@PathVariable", "@RequestHeader", "@RequestBody", "service.history", "service.change"):
            self.assertNotIn(forbidden, self.display, forbidden)
        self.assertIn("new OperationWorkflow.Actor(actor,cell,facility,Set.of())", self.membership)
        self.assertNotIn("medicuria_permissions", self.membership)
        fields = re.search(r"public record Display\(([^)]*)\)", self.display).group(1)
        schema = self.doc["components"]["schemas"]["DisplayProfile"]["properties"]
        self.assertEqual([x.split()[-1] for x in fields.split(",")], list(schema))
        for hidden in ("version", "changedBy", "changedAt"):
            self.assertNotIn(hidden, schema)
        self.assertEqual(schema["values"], {"$ref": "#/components/schemas/CurrentValues"})

    def test_records(self):
        for name in ("Values", "Profile", "Change", "ChangeRequest"):
            fields = re.search(r"public record %s\(([^)]*)\)" % name, self.service).group(1)
            self.assertEqual([f.split()[-1] for f in fields.split(",")], list(self.doc["components"]["schemas"][name]["properties"]), name)

    def test_records_of_waiting_changes(self):
        changes = (JAVA / "FacilityProfileChanges.java").read_text(encoding="utf-8")
        for name in ("Changes", "Waiting", "Decided", "Decision", "FieldChange"):
            fields = re.search(r"public record %s\(([^)]*)\)" % name, changes).group(1)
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
