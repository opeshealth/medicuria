"""Compare the M35 OpenAPI document with the dedicated Spring controller and store."""
import re
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
JAVA = ROOT / "services/integration-management-core/src/main/java/org/medicuria/integrationmanagement"
API = (JAVA / "IntegrationApi.java").read_text(encoding="utf-8")
STORE = (JAVA / "IntegrationStore.java").read_text(encoding="utf-8")
DOC = yaml.safe_load((ROOT / "contracts/openapi/medicuria-m35-integrations-v1.yaml").read_text(encoding="utf-8"))
PREFIX = re.search(r'@RequestMapping\("([^"]+)"\)', API)[1]
ROUTES = {f"{method.upper()} {PREFIX}{path}" for method, path in
          re.findall(r'@(Get|Post|Put|Patch|Delete)Mapping\("([^"]+)"\)', API)}
OPERATIONS = {f"{method.upper()} {path}": op for path, item in DOC["paths"].items()
              for method, op in item.items() if method in {"get", "post", "put", "patch", "delete"}}
SCHEMAS = DOC["components"]["schemas"]

# Operation IDs are used by generated clients. The success status belongs to the
# business operation, including a worker tick and accepted-but-undelivered attempts.
SUCCESS = {
    "listIntegrationFacilitySettings": 200, "changeIntegrationFacilitySetting": 200, "listIntegrationFacilitySettingHistory": 200,
    "listIntegrationGovernance": 200, "createPartner": 201, "transitionPartner": 200,
    "createApiProduct": 201, "publishApiProduct": 200, "requestDeveloperApplication": 201,
    "reviewDeveloperApplication": 200, "proposeMapping": 201, "reviewMapping": 200,
    "ingestTrustedSourceMetadata": 201, "reviewQuarantinedMessage": 200,
    "requestReplayReview": 201, "reviewReplayWithoutDispatch": 200, "createEventType": 201,
    "transitionEventType": 200, "dispatchIntegrationReplay": 201, "scheduleIntegrationDelivery": 201,
    "runDueIntegrationDeliveries": 200, "resolveIntegrationDeadLetter": 200,
    "rotateDeveloperAppCredential": 200,
}
DELIVERY = {
    # path, Java request record and the store method that checks permission.
    "/event_types": ("EventType", "eventType"),
    "/event_types/{id}/{action}": ("Version", "eventTypeAction"),
    "/deliveries/dispatch": ("Dispatch", "dispatch"),
    "/deliveries/schedule": ("ScheduleRequest", "schedule"),
    "/deliveries/run-due": ("RunRequest", "claimDue"),
    "/dead_letters/{id}/resolve": ("DeadLetterDecision", "resolveDeadLetter"),
}


def resolve(ref):
    value = DOC
    for key in ref.removeprefix("#/").split("/"):
        value = value[key]
    return value


def walk(value):
    if isinstance(value, dict):
        if "$ref" in value:
            yield value["$ref"]
        for child in value.values():
            yield from walk(child)
    if isinstance(value, list):
        for child in value:
            yield from walk(child)


class IntegrationContractTest(unittest.TestCase):
    def test_controller_paths_public_ids_and_success_codes(self):
        self.assertEqual("3.1.0", DOC["openapi"])
        self.assertEqual(ROUTES, set(OPERATIONS))
        self.assertCountEqual(SUCCESS.keys(), [op["operationId"] for op in OPERATIONS.values()])
        for route, op in OPERATIONS.items():
            with self.subTest(route=route):
                self.assertEqual([str(SUCCESS[op["operationId"]])],
                                 [str(code) for code in op["responses"] if str(code).startswith("2")])
                self.assertEqual([{"bearerAuth": []}], op.get("security", DOC["security"]))
                params = [resolve(p["$ref"]) if "$ref" in p else p for p in op.get("parameters", [])]
                self.assertEqual(set(re.findall(r"\{(\w+)\}", route)),
                                 {p["name"] for p in params if p["in"] == "path" and p["required"]})
                headers = [p for p in params if p["in"] == "header" and p["name"] == "Idempotency-Key"]
                keyed = route.startswith("POST ") and not route.endswith("/deliveries/run-due")
                self.assertEqual(int(keyed), len(headers))
                if keyed:
                    self.assertTrue(headers[0]["required"])
                    self.assertEqual("uuid", headers[0]["schema"]["format"])

    def test_delivery_requests_and_store_permissions(self):
        self.assertIn("var claims=claimDue(a,limit);", STORE)
        for path, (record, authority_method) in DELIVERY.items():
            with self.subTest(path=path):
                op = OPERATIONS[f"POST {PREFIX}{path}"]
                request = op["requestBody"]
                self.assertEqual(path != "/deliveries/run-due", request["required"])
                self.assertEqual(f"#/components/schemas/{record}",
                                 request["content"]["application/json"]["schema"]["$ref"])
                fields = re.search(rf"public record {record}\(([^)]+)\)", STORE)[1]
                self.assertEqual({field.split()[-1] for field in fields.split(",")},
                                 set(SCHEMAS[record]["properties"]))
                guard = re.search(rf'public [^\n]+ {authority_method}\([^)]*\)\s*\{{\s*'
                                  r'a\.require\("([^"]+)"\)', STORE)
                self.assertIsNotNone(guard, authority_method)
                self.assertEqual(guard[1], op["x-permission"])
                self.assertTrue({"400", "401", "403", "409", "422", "503"}.issubset(op["responses"]))
                if path != "/deliveries/run-due":
                    self.assertIn("404", op["responses"])

    def test_worker_and_dispatch_results(self):
        tick = OPERATIONS[f"POST {PREFIX}/deliveries/run-due"]
        dispatch = OPERATIONS[f"POST {PREFIX}/deliveries/dispatch"]
        self.assertEqual("#/components/schemas/DeliveryRun",
                         tick["responses"]["200"]["content"]["application/json"]["schema"]["$ref"])
        self.assertEqual("#/components/schemas/DispatchReply",
                         dispatch["responses"]["201"]["content"]["application/json"]["schema"]["$ref"])
        self.assertEqual((1, 50, 10), tuple(SCHEMAS["RunRequest"]["properties"]["limit"][field]
                                           for field in ("minimum", "maximum", "default")))
        max_deadline = int(re.search(r"MAX_DEADLINE_SECONDS=(\d+)", STORE)[1])
        self.assertEqual(max_deadline, SCHEMAS["ScheduleRequest"]["properties"]["deadlineSeconds"]["maximum"])
        outcome_source = (JAVA / "OutboundAdapter.java").read_text(encoding="utf-8")
        adapter_outcomes = set(re.search(r"enum Outcome\{([^}]+)\}", outcome_source)[1].split(","))
        self.assertEqual(adapter_outcomes | {"NOT_CONFIGURED"}, set(SCHEMAS["DeliveryOutcome"]["enum"]))
        row = SCHEMAS["DeliveryRun"]["properties"]["results"]["items"]
        self.assertEqual({"scheduleId", "replayId", "result"}, set(row["required"]))
        self.assertEqual({"PENDING", "COMPLETED", "DEAD_LETTERED", "BLOCKED", "EXPIRED", "LEASE_LOST", "ERROR"},
                         set(row["properties"]["result"]["enum"]))

    def test_schema_references_resolve(self):
        self.assertEqual("bearer", DOC["components"]["securitySchemes"]["bearerAuth"]["scheme"])
        for ref in walk(DOC):
            with self.subTest(ref=ref):
                self.assertTrue(ref.startswith("#/"))
                self.assertIsInstance(resolve(ref), dict)


if __name__ == "__main__":
    unittest.main()
