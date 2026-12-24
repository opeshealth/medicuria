#!/usr/bin/env python3
"""Route/method parity for the M21 ProcurementApi controller and its OpenAPI inventory.

Route/method/security only, not Java DTO schemas. Kept separate from the shared operations
route inventory so M21 can evolve without colliding with other operations modules.
"""
import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
CONTRACT = ROOT / "contracts/openapi/medicuria-m21-procurement-routes-v1.json"
JAVA = ROOT / "services/operations-core/src/main/java/org/medicuria/operations"


# ProcurementApi, the procurement office lists (ProcurementOfficeApi) and the first of two signatures (ApprovalsInboxApi).
CONTROLLERS = ("ProcurementApi.java", "ProcurementOfficeApi.java", "ApprovalsInboxApi.java")
M21 = "/api/v1/operations/M21/procurement"


def java_routes():
    found = {}
    for name in CONTROLLERS:
        source = (JAVA / name).read_text(encoding="utf-8")
        base = re.search(r'@RequestMapping\("([^"]+)"\)', source)
        base = base.group(1) if base else ""
        for method, suffix in re.findall(r'@(Get|Post|Put|Patch|Delete)Mapping\("([^"]+)"\)', source):
            key = (method.lower(), base + suffix)
            if not key[1].startswith(M21):
                continue  # ApprovalsInboxApi also serves governance routes documented elsewhere
            assert key not in found, key
            found[key] = True
        assert "requireAuthoritativeGrant" in source and "@AuthenticationPrincipal Jwt" in source, name
    return set(found)


class ProcurementOpenApiParity(unittest.TestCase):
    def test_exact_route_inventory(self):
        doc = json.loads(CONTRACT.read_text(encoding="utf-8"))
        actual = {(m, p) for p, ops in doc["paths"].items() for m in ops}
        self.assertEqual(java_routes(), actual)
        self.assertEqual(36, len(actual))  # 6 ProcurementApi + 29 office + 1 first signature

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
        source = (JAVA / "ProcurementApi.java").read_text(encoding="utf-8")
        for forbidden in ("cellId", "facilityId", "@RequestHeader", "@RequestParam"):
            self.assertNotIn(forbidden, source)


if __name__ == "__main__":
    unittest.main()
