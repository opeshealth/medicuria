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
CONTRACT = ROOT / "contracts/openapi/synqoria-operations-controller-routes-v1.json"
CONTROLLERS = ("OperationsApi", "OperationsIntegrationApi", "OperationsConnectorApi")
JAVA = ROOT / "services/operations-core/src/main/java/org/synqoria/operations"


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


if __name__ == "__main__":
    unittest.main()
