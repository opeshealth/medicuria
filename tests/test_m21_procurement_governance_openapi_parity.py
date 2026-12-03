#!/usr/bin/env python3
"""Route/method parity for the M21 ProcurementGovernanceApi controller and its OpenAPI inventory.

Route/method/security only, not Java DTO schemas. Also guards that the fail-closed external seams
cannot be turned into a connected adapter without this test (and review) changing.
"""
import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
CONTRACT = ROOT / "contracts/openapi/medicuria-m21-procurement-governance-routes-v1.json"
JAVA = ROOT / "services/operations-core/src/main/java/org/medicuria/operations"
MIGRATIONS = ROOT / "services/operations-core/db/migration"


def java_routes():
    source = (JAVA / "ProcurementGovernanceApi.java").read_text(encoding="utf-8")
    base = re.search(r'@RequestMapping\("([^"]+)"\)', source).group(1)
    found = {}
    for method, suffix in re.findall(r'@(Get|Post|Put|Patch|Delete)Mapping\("([^"]+)"\)', source):
        key = (method.lower(), base + suffix)
        assert key not in found, key
        found[key] = True
    assert "requireAuthoritativeGrant" in source and "@AuthenticationPrincipal Jwt" in source
    return set(found)


class ProcurementGovernanceOpenApiParity(unittest.TestCase):
    def test_exact_route_inventory(self):
        doc = json.loads(CONTRACT.read_text(encoding="utf-8"))
        actual = {(m, p) for p, ops in doc["paths"].items() for m in ops}
        self.assertEqual(java_routes(), actual)
        self.assertEqual(10, len(actual))

    def test_security_and_overstatement_guards(self):
        doc = json.loads(CONTRACT.read_text(encoding="utf-8"))
        self.assertIn("No external finance/ERP integration", doc["info"]["description"])
        self.assertIn("UNAPPROVED", doc["info"]["description"])
        for path, ops in doc["paths"].items():
            self.assertTrue(path.startswith("/api/v1/operations/M21/procurement/"))
            for op in ops.values():
                self.assertEqual([{"hospitalWorkforceBearer": []}], op["security"])
                self.assertIn("RLS", op["x-scope-policy"])
                self.assertTrue(op["x-required-permission"].startswith("m21:"))
                for code in ("401", "403", "409", "422"):
                    self.assertIn(code, op["responses"])

    def test_controller_does_not_read_scope_from_request(self):
        source = (JAVA / "ProcurementGovernanceApi.java").read_text(encoding="utf-8")
        for forbidden in ("cellId", "facilityId", "@RequestHeader", "@RequestParam"):
            self.assertNotIn(forbidden, source)

    def test_seams_stay_fail_closed(self):
        service = (JAVA / "ProcurementGovernanceService.java").read_text(encoding="utf-8")
        dispatch = service[service.index("public Map<String,Object> dispatch("):]
        self.assertIn('throw new WorkflowViolation("external_integration_not_connected")', dispatch)
        for forbidden in ("jdbc.update", "RestClient", "HttpClient", "URI.create", "outbox"):
            self.assertNotIn(forbidden, dispatch)
        doc = json.loads(CONTRACT.read_text(encoding="utf-8"))
        op = doc["paths"]["/api/v1/operations/M21/procurement/integrations/{seam}/dispatch"]["post"]
        self.assertIn("503", op["responses"])

    def test_migrations_are_additive_and_force_rls(self):
        for name in ("V023__m21_procurement_policy_minimum_quotations.sql", "V024__m21_supplier_contracts.sql"):
            sql = (MIGRATIONS / name).read_text(encoding="utf-8")
            code = re.sub(r"--[^\n]*", "", sql)
            self.assertRegex(code, r"FORCE ROW LEVEL SECURITY")
            self.assertNotRegex(code, r"(?i)\bDROP\s+TABLE\b|\bALTER\s+ROLE\b|GRANT\s+(UPDATE|DELETE|ALL)")
            self.assertRegex(code, r"GRANT SELECT,INSERT ON")
        self.assertIn("policy/{version}/activate", CONTRACT.read_text(encoding="utf-8"))
        policy = (MIGRATIONS / "V023__m21_procurement_policy_minimum_quotations.sql").read_text(encoding="utf-8")
        for needle in ("m21_policy_maker_checker", "m21_policy_immutable", "procurement_policy_audit", "m21_policy_audit_activated"):
            self.assertIn(needle, policy)
        self.assertNotRegex(re.sub(r"--[^\n]*", "", policy), r"(?i)DEFAULT\s+\d")  # no shipped policy value


if __name__ == "__main__":
    unittest.main()
