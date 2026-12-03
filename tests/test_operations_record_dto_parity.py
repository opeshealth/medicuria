"""Verify published operations DTO OpenAPI fields against authoritative Java records.

This is structural Java-record parity, not a substitute for runtime validation,
JSON serialization tests, per-operation schema bindings or clinical acceptance.
"""
import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
CONTRACT = ROOT / "contracts/openapi/medicuria-operations-record-dtos-v1.json"
EXPECTED = {
    "NewItem", "TransitionItem", "Review", "StockMovementRequest", "StockBalanceView",
    "ProcurementStatus", "StockCount", "CountRequest", "ProcurementExport",
    "BarcodeStock", "VehicleReservation", "ReserveVehicleRequest",
    "PublicationCursor", "PublicationPage", "NotificationLease", "Item"
}


def split_record_fields(body):
    fields, token, depth = [], "", 0
    for char in body:
        if char == "<":
            depth += 1
        elif char == ">":
            depth -= 1
            if depth < 0:
                raise AssertionError("invalid generic type brackets")
        if char == "," and depth == 0:
            fields.append(token.strip())
            token = ""
        else:
            token += char
    if token.strip():
        fields.append(token.strip())
    if depth:
        raise AssertionError("unbalanced generic brackets")
    result = {}
    for field in fields:
        match = re.fullmatch(r"([A-Za-z0-9_<>, ?]+)\s+(\w+)", field)
        if match is None:
            raise AssertionError(f"unparsed Java record field {field!r}")
        result[match.group(2)] = match.group(1).replace(" ", "")
    return result


def java_record_fields(source, name):
    pattern = r"\brecord\s+" + re.escape(name) + r"\s*\((.*?)\)\s*\{"
    matches = re.findall(pattern, source, flags=re.S)
    if len(matches) != 1:
        raise AssertionError(f"expected exactly one Java record {name}: got {len(matches)}")
    return split_record_fields(matches[0])


def as_openapi_type(java_type):
    direct = {
        "String": {"type": "string"},
        "UUID": {"type": "string", "format": "uuid"},
        "Instant": {"type": "string", "format": "date-time"},
        "long": {"type": "integer", "format": "int64"},
        "int": {"type": "integer", "format": "int32"},
        "boolean": {"type": "boolean"},
        "Map<String,Object>": {"type": "object", "additionalProperties": True},
        "List<Map<String,Object>>": {
            "type": "array",
            "items": {"type": "object", "additionalProperties": True}
        }
    }
    return direct.get(java_type, {"$ref": "#/components/schemas/" + java_type})


class OperationsRecordDtoParityTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.document = json.loads(CONTRACT.read_text(encoding="utf-8"))
        cls.schemas = cls.document["components"]["schemas"]

    def test_exact_java_record_fields_and_types(self):
        self.assertEqual("3.1.0", self.document["openapi"])
        self.assertEqual(EXPECTED, set(self.schemas))
        for name, schema in self.schemas.items():
            with self.subTest(record=name):
                path = ROOT / schema["x-java-source"]
                self.assertTrue(path.is_file())
                self.assertTrue(path.resolve().is_relative_to(ROOT.resolve()))
                self.assertEqual(name, schema["x-java-record"])
                fields = java_record_fields(path.read_text(encoding="utf-8"), name)
                self.assertEqual(set(fields), set(schema["properties"]))
                self.assertFalse(schema["additionalProperties"])
                for field, actual_type in fields.items():
                    p = schema["properties"][field]
                    self.assertEqual(actual_type, p["x-java-type"])
                    expected = as_openapi_type(actual_type)
                    self.assertEqual(expected, {k: v for k, v in p.items() if k != "x-java-type"})

    def test_nested_schema_references_are_defined(self):
        for name, schema in self.schemas.items():
            for field, props in schema["properties"].items():
                if "$ref" in props:
                    self.assertIn(props["$ref"].split("/")[-1], self.schemas, (name, field))

    def test_no_fabricated_endpoint_acceptance_claim(self):
        self.assertEqual({}, self.document["paths"])
        self.assertIn("not a substitute", __doc__)


if __name__ == "__main__":
    unittest.main()
