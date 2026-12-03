#!/usr/bin/env python3
"""Fail-closed parity check for existing operations Spring MVC annotated routes.

This test verifies routes, HTTP methods, operation identity and bearer-security
declarations, NOT Java request/response DTO schemas or runtime clinical safety.
"""
import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
CONTRACT = ROOT / "contracts/openapi/medicuria-operations-controller-routes-v1.json"
CONTROLLERS = ("OperationsApi", "OperationsIntegrationApi", "OperationsConnectorApi")
JAVA = ROOT / "services/operations-core/src/main/java/org/medicuria/operations"


def java_routes():
    found = {}
    for controller in CONTROLLERS:
        source = (JAVA / (controller + ".java")).read_text(encoding="utf-8")
        base = re.search(r'@RequestMapping\("([^"]+)"\)', source)
        if not base:
            raise AssertionError(f"{controller}: no class-level request mapping")
        matches = re.findall(r'@(Get|Post|Put|Patch|Delete)Mapping\("([^"]+)"\)', source)
        if not matches:
            raise AssertionError(f"{controller}: no method mappings")
        for method, suffix in matches:
            key = (method.lower(), base.group(1) + suffix)
            if key in found:
                raise AssertionError(f"duplicate Java mapping {key}")
            found[key] = controller
        if "@AuthenticationPrincipal Jwt" not in source or "requireAuthoritativeGrant" not in source:
            raise AssertionError(f"{controller}: authoritative workforce gate missing")
    return found


def contract_routes(document):
    result = {}
    for path, methods in document["paths"].items():
        if not path.startswith("/api/v1/operations/"):
            raise AssertionError(f"unexpected route namespace: {path}")
        for method, operation in methods.items():
            key = (method, path)
            if key in result:
                raise AssertionError(f"duplicate contract mapping {key}")
            result[key] = operation
    return result


class OperationsControllerOpenApiParityTest(unittest.TestCase):
    def test_java_route_method_inventory_exact(self):
        document = json.loads(CONTRACT.read_text(encoding="utf-8"))
        self.assertEqual("3.1.0", document["openapi"])
        expected = java_routes()
        actual = contract_routes(document)
        self.assertEqual(set(expected), set(actual), {
            "missing_in_contract": sorted(set(expected) - set(actual)),
            "stale_contract_entries": sorted(set(actual) - set(expected)),
        })
        self.assertEqual(21, len(actual), "unexpected API route-method count; review source changes")

    def test_security_metadata_and_non_overstated_scope(self):
        document = json.loads(CONTRACT.read_text(encoding="utf-8"))
        self.assertEqual("bearer", document["components"]["securitySchemes"]["hospitalWorkforceBearer"]["scheme"])
        for key, operation in contract_routes(document).items():
            with self.subTest(operation=key):
                self.assertEqual([{"hospitalWorkforceBearer": []}], operation["security"])
                self.assertEqual(java_routes()[key], operation["x-java-controller"])
                self.assertIn("RLS", operation["x-scope-policy"])
                self.assertIn("DTO schema verification outstanding", operation["x-parity-level"])
                self.assertIn("401", operation["responses"])
                self.assertIn("403", operation["responses"])
                self.assertIn("409", operation["responses"])
                self.assertIn("422", operation["responses"])


def m23_enumeration():
    return json.loads(CONTRACT.read_text(encoding="utf-8"))["components"]["x-module-field-enumerations"]["M23"]


class M23FieldEnumerationParityTest(unittest.TestCase):
    catalog = (JAVA / "domain/ModuleCatalog.java").read_text(encoding="utf-8")
    rules = (JAVA / "domain/MaintenanceRules.java").read_text(encoding="utf-8")

    def java_allowed(self):
        found = re.search(r'Set\.of\("ASSET","WORK_ORDER","FACILITY_REQUEST"\),Set\.of\(([^)]+)\)', self.catalog)
        self.assertIsNotNone(found, "M23 allowedFields not found in ModuleCatalog")
        return sorted(re.findall(r'"(\w+)"', found.group(1)))

    def java_pattern(self, name):
        found = re.search(r'Pattern ' + name + r'=Pattern\.compile\("(.*?)"\)', self.rules)
        self.assertIsNotNone(found, name)
        return "^" + found.group(1).replace("\\\\", "\\") + "$"

    def test_allowed_fields_match_module_catalog_exactly(self):
        self.assertEqual(self.java_allowed(), m23_enumeration()["allowedFields"])

    def test_five_constrained_fields_are_enumerated_and_allowed(self):
        constrained = m23_enumeration()["constrained"]
        self.assertEqual({"serial", "supplierName", "installedOn", "warrantyExpiresOn", "severity"}, set(constrained))
        self.assertLessEqual(set(constrained), set(self.java_allowed()))

    def test_constraints_match_maintenance_rules(self):
        constrained = m23_enumeration()["constrained"]
        self.assertEqual(self.java_pattern("SERIAL"), constrained["serial"]["pattern"])
        self.assertEqual(self.java_pattern("MAKER"), constrained["supplierName"]["pattern"])
        self.assertEqual(self.java_pattern("ISO_DATE"), constrained["installedOn"]["pattern"])
        self.assertEqual(self.java_pattern("ISO_DATE"), constrained["warrantyExpiresOn"]["pattern"])
        severities = re.search(r'WORK_SEVERITIES=Set\.of\(([^)]+)\)', self.rules).group(1)
        self.assertEqual(sorted(re.findall(r'"(\w+)"', severities)), constrained["severity"]["enum"])
        for field in constrained.values():
            self.assertIn(field["violation"], self.rules)

    def test_negative_a_field_the_catalog_rejects_is_not_enumerated(self):
        self.assertNotIn("assetSeverity", m23_enumeration()["allowedFields"])
        self.assertEqual(len(set(m23_enumeration()["allowedFields"])), len(m23_enumeration()["allowedFields"]))

    def test_item_write_operations_reference_the_enumeration(self):
        paths = json.loads(CONTRACT.read_text(encoding="utf-8"))["paths"]
        for path in ("/api/v1/operations/{module}/items", "/api/v1/operations/{module}/items/{itemId}/transitions"):
            self.assertEqual("#/components/x-module-field-enumerations", paths[path]["post"]["x-field-enumeration"])


if __name__ == "__main__":
    unittest.main()
