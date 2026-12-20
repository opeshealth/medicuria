#!/usr/bin/env python3
"""Parity of M25 transport controller routes, methods, permissions and request DTO fields with the OpenAPI contract (engineering, not certification)."""
import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
CONTRACT = ROOT / "contracts/openapi/medicuria-operations-m25-transport-v1.json"
JAVA = ROOT / "services/operations-core/src/main/java/org/medicuria/operations"


def java_routes(source):
    found = re.search(r'@RequestMapping\("([^"]+)"\)', source)
    base = found.group(1) if found else ""
    return {(m.lower(), base + s) for m, s in re.findall(r'@(Get|Post|Put)Mapping\("([^"]+)"', source)}


class M25TransportContractTest(unittest.TestCase):
    def setUp(self):
        self.doc = json.loads(CONTRACT.read_text(encoding="utf-8"))
        self.api = (JAVA / "TransportApi.java").read_text(encoding="utf-8")
        self.board_api = (JAVA / "TransportBoardApi.java").read_text(encoding="utf-8")
        self.svc = (JAVA / "TransportService.java").read_text(encoding="utf-8")
        self.board = (JAVA / "TransportBoardService.java").read_text(encoding="utf-8")
        self.tracking_api = (JAVA / "TransportTrackingApi.java").read_text(encoding="utf-8")
        self.tracking = (JAVA / "TransportTrackingService.java").read_text(encoding="utf-8")

    def test_routes_and_methods_match_controllers(self):
        contract = {(m, p) for p, ms in self.doc["paths"].items() for m in ms}
        self.assertEqual(java_routes(self.api) | java_routes(self.board_api) | java_routes(self.tracking_api), contract)
        self.assertEqual(13, len(contract))  # V921 vehicle availability (TransportTrackingApi) added in round 2

    def test_telemetry_seam_is_documented_hmac_only_and_fail_closed(self):
        cb = self.doc["paths"]["/api/v1/operations/provider-callbacks/M25/{provider}/{cell}/{facility}"]["post"]
        self.assertEqual([{"providerHmac": []}], cb["security"])
        self.assertNotIn("hospitalWorkforceBearer", json.dumps(cb["security"]))
        self.assertIn("NO GPS vendor", cb["x-scope-policy"])
        self.assertEqual({"200", "401", "409"}, set(cb["responses"]))
        for h in ("X-Medicuria-Key-Id", "X-Medicuria-Timestamp", "X-Medicuria-Signature"):
            self.assertIn(h, [p["name"] for p in cb["parameters"]])
            self.assertIn(h, self.tracking_api)
        body = cb["requestBody"]["content"]["application/json"]["schema"]["properties"]
        for field in body:  # every documented body field is actually read by the ingest service
            self.assertIn('"%s"' % field, self.tracking, field)
        self.assertIn("verify(provider,cell,facility", self.tracking_api)
        self.assertIn("unconfigured()", (JAVA / "GpsProviderAdapter.java").read_text(encoding="utf-8"))

    def test_every_operation_is_bearer_secured_and_gated_in_java(self):
        for source in (self.api, self.board_api):
            self.assertIn("requireAuthoritativeGrant", source)
            self.assertNotIn("X-", source)  # scope comes from the verified identity only
        self.assertIn("requireAuthoritativeGrant", self.tracking_api)
        for path, methods in self.doc["paths"].items():
            for method, op in methods.items():
                if "provider-callbacks" in path:
                    continue  # HMAC provider seam, asserted in test_telemetry_seam_is_documented_hmac_only_and_fail_closed
                with self.subTest(path=path, method=method):
                    self.assertEqual([{"hospitalWorkforceBearer": []}], op["security"])
                    self.assertIn("RLS", op["x-scope-policy"])
                    for code in ("401", "403", "409", "422"):
                        self.assertIn(code, op["responses"])

    def test_required_permissions_are_enforced_by_the_services(self):
        granted = set(re.findall(r'a\.require\("(m25:[a-z]+)"\)', self.svc + self.board + self.tracking))
        declared = {op["x-required-permission"] for ms in self.doc["paths"].values() for op in ms.values() if "x-required-permission" in op}
        self.assertEqual(declared, granted)

    def test_request_dtos_match_java_records(self):
        records = {
            "EventRequest": (self.svc, ("type", "occurredAt", "latitude", "longitude", "source", "sourceEventId")),
            "CostRequest": (self.svc, ("amountMinor", "currency", "costCentreRef", "noteRef")),
            "ExceptionRequest": (self.svc, ("kind", "delayMinutes", "detail", "idempotencyKey")),
            "DispatchResponse": (self.api, ("accept", "reason")),
            "ExceptionResolution": (self.api, ("outcome", "note")),
            "AvailabilityRequest": (self.tracking, ("commandId", "availability", "reason")),
        }
        for name, (src, fields) in records.items():
            m = re.search(r"public record %s\(([^)]*)\)" % name, src)
            self.assertIsNotNone(m, name)
            self.assertEqual(fields, tuple(p.strip().split()[-1] for p in m.group(1).split(",")), name)
        schemas = {tuple(op["requestBody"]["content"]["application/json"]["schema"]["properties"].keys())
                   for ms in self.doc["paths"].values() for op in ms.values() if "requestBody" in op}
        telemetry = ("eventId", "vehicleRef", "recordedAt", "latitude", "longitude", "accuracyM", "speedKmh", "headingDeg")
        self.assertEqual(schemas, {fields for _, fields in records.values()} | {telemetry})

    def test_migration_is_authority_light_and_append_only(self):
        sql = (ROOT / "services/operations-core/db/migration/V036__m25_trip_exceptions.sql").read_text(encoding="utf-8")
        self.assertIn("FORCE ROW LEVEL SECURITY", sql)
        self.assertNotIn("GRANT UPDATE", sql)
        self.assertNotIn("GRANT ALL", sql)
        self.assertIn("GRANT SELECT,INSERT ON", sql)


if __name__ == "__main__":
    unittest.main()
