#!/usr/bin/env python3
"""Route/method parity for the M21 ProcurementCodeApi and guards that the governed code sets ship empty."""
import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
CONTRACT = ROOT / "contracts/openapi/medicuria-m21-procurement-code-governance-routes-v1.json"
JAVA = ROOT / "services/operations-core/src/main/java/org/medicuria/operations"
MIGRATION = ROOT / "services/operations-core/db/migration/V045__m21_procurement_governed_code_sets.sql"


class ProcurementCodeOpenApiParity(unittest.TestCase):
    def test_exact_route_inventory_and_security(self):
        source = (JAVA / "ProcurementCodeApi.java").read_text(encoding="utf-8")
        base = re.search(r'@RequestMapping\("([^"]+)"\)', source).group(1)
        routes = {(m.lower(), base + s) for m, s in re.findall(r'@(Get|Post|Put|Patch|Delete)Mapping\("([^"]+)"\)', source)}
        doc = json.loads(CONTRACT.read_text(encoding="utf-8"))
        self.assertEqual(routes, {(m, p) for p, ops in doc["paths"].items() for m in ops})
        self.assertEqual(3, len(routes))
        for ops in doc["paths"].values():
            for op in ops.values():
                self.assertEqual([{"hospitalWorkforceBearer": []}], op["security"])
                self.assertTrue(op["x-required-permission"].startswith("m21:"))
        for forbidden in ("cellId", "facilityId", "@RequestHeader", "@RequestParam"):
            self.assertNotIn(forbidden, source)

    def test_migration_seeds_nothing_and_is_forced(self):
        code = re.sub(r"--[^\n]*", "", MIGRATION.read_text(encoding="utf-8"))
        self.assertRegex(code, "FORCE ROW LEVEL SECURITY")
        self.assertNotRegex(code, r"(?i)\bDROP\s+TABLE\b|\bALTER\s+ROLE\b|GRANT\s+(UPDATE|DELETE|ALL)")
        inserts = re.findall(r"INSERT INTO medicuria_operations\.(\w+)", code)
        self.assertEqual({"procurement_code_audit"}, set(inserts), "only the audit triggers may insert")
        for needle in ("m21_code_maker_checker", "m21_code_immutable", "m21_code_version_order"):
            self.assertIn(needle, code)


if __name__ == "__main__":
    unittest.main()
