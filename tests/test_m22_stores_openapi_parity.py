#!/usr/bin/env python3
"""Parity of M22 stores controller routes, methods, permissions and request DTO fields with the OpenAPI contract."""
import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
CONTRACT = ROOT / "contracts/openapi/medicuria-operations-m22-stores-v1.json"
JAVA = ROOT / "services/operations-core/src/main/java/org/medicuria/operations"


def java_routes(source):
    base = re.search(r'@RequestMapping\("([^"]+)"\)', source).group(1)
    return {(m.lower(), base + s) for m, s in re.findall(r'@(Get|Post|Put)Mapping\("([^"]+)"', source)}


class M22StoresContractTest(unittest.TestCase):
    def setUp(self):
        self.doc = json.loads(CONTRACT.read_text(encoding="utf-8"))
        self.api = (JAVA / "StockControlApi.java").read_text(encoding="utf-8")
        self.svc = (JAVA / "StockControlService.java").read_text(encoding="utf-8")

    def test_routes_and_methods_match_controller(self):
        contract = {(m, p) for p, ms in self.doc["paths"].items() for m in ms}
        self.assertEqual(java_routes(self.api), contract)
        self.assertEqual(16, len(contract))  # 11 + custody + returns-review + classification-review + return disposition + open stock counts; kept equal to the controller route count

    def test_every_operation_is_bearer_secured_and_gated_in_java(self):
        self.assertIn("requireAuthoritativeGrant", self.api)
        self.assertNotIn("X-", self.api)  # no scope headers: scope comes from the verified identity only
        for path, methods in self.doc["paths"].items():
            for method, op in methods.items():
                with self.subTest(path=path, method=method):
                    self.assertEqual([{"hospitalWorkforceBearer": []}], op["security"])
                    self.assertIn("RLS", op["x-scope-policy"])
                    for code in ("401", "403", "409", "422"):
                        self.assertIn(code, op["responses"])

    def test_required_permissions_are_enforced_by_the_service(self):
        granted = set(re.findall(r'actor\.require\("(m22:[a-z]+)"\)', self.svc))
        for pair in re.findall(r'actor\.require\([^;]*?\?"(m22:[a-z]+)":"(m22:[a-z]+)"\)', self.svc):
            granted.update(pair)  # recordCustody picks issue/return by movement kind
        declared = {t for ms in self.doc["paths"].values() for op in ms.values()
                    for t in re.findall(r"m22:[a-z]+", op["x-required-permission"])}
        self.assertEqual(declared, granted)

    def test_request_dtos_match_java_records(self):
        records = {
            "LotRequest": ("lot", "expiryDate", "supplierRef"),
            "ReorderRequest": ("reorderPoint", "reorderQuantity", "maxLevel", "expectedVersion"),
            "AdjustmentRequest": ("lot", "bin", "direction", "quantity", "reasonCode", "narrative", "commandId"),
            "CountAdjustmentRequest": ("reasonCode", "narrative", "commandId"),
            "Decision": ("accept",),
            "TransferRequest": ("lot", "fromBin", "toBin", "quantity", "referenceCode", "commandId"),
            "CustodyRequest": ("unitRef", "conditionCode", "note", "commandId"),
            "DispositionRequest": ("outcome", "referenceCode", "narrative", "commandId"),
        }
        for name, fields in records.items():
            m = re.search(r"public record %s\(([^)]*)\)" % name, self.svc)
            self.assertIsNotNone(m, name)
            java_fields = tuple(p.strip().split()[-1] for p in m.group(1).split(","))
            self.assertEqual(fields, java_fields, name)
        schemas = [op["requestBody"]["content"]["application/json"]["schema"]["properties"].keys()
                   for ms in self.doc["paths"].values() for op in ms.values() if "requestBody" in op]
        self.assertEqual({tuple(s) for s in schemas}, {
            records["LotRequest"], records["ReorderRequest"], records["AdjustmentRequest"][:6] + ("commandId",),
            records["CountAdjustmentRequest"], records["Decision"], records["TransferRequest"], records["CustodyRequest"],
            records["DispositionRequest"]})


if __name__ == "__main__":
    unittest.main()
