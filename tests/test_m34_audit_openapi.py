"""Validate the dedicated M34 OpenAPI inventory and its provenance and retention contracts."""
from pathlib import Path
import re
import unittest

import yaml

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / "services/audit-core/src/main/java/org/medicuria/auditcore"
API = (BASE / "AuditApi.java").read_text(encoding="utf-8")
STORE = (BASE / "AuditStore.java").read_text(encoding="utf-8")
RULES = (BASE / "Rules.java").read_text(encoding="utf-8")
DOC = yaml.safe_load((ROOT / "contracts/openapi/medicuria-m34-audit-v1.yaml").read_text(encoding="utf-8"))
PREFIX = re.search(r'@RequestMapping\("([^"]+)"\)', API)[1]
SCHEMAS = DOC["components"]["schemas"]


def resolve(ref):
    value = DOC
    for key in ref.removeprefix("#/").split("/"):
        value = value[key]
    return value


class AuditContractTest(unittest.TestCase):
    def test_inventory_and_access(self):
        implemented = {(verb.lower(), PREFIX + path) for verb, path in
                       re.findall(r'@(Get|Post|Put|Patch|Delete)Mapping\("([^"]+)"\)', API)}
        actual = set()
        ids = []
        for path, item in DOC["paths"].items():
            for verb, op in item.items():
                actual.add((verb, path))
                ids.append(op["operationId"])
                with self.subTest(path=path, verb=verb):
                    self.assertEqual([{"bearerAuth": []}], op.get("security", DOC["security"]))
                    params = [resolve(p["$ref"]) if "$ref" in p else p for p in op.get("parameters", [])]
                    self.assertEqual(set(re.findall(r"\{(\w+)\}", path)),
                                     {p["name"] for p in params if p["in"] == "path" and p["required"]})
                    self.assertEqual(verb == "post", any(p["name"] == "Idempotency-Key" and
                                         p["in"] == "header" and p["required"] for p in params))
        self.assertEqual(implemented, actual)
        self.assertEqual(len(ids), len(set(ids)))

    def test_offset_and_subject_provenance(self):
        get_routes = re.findall(r'@GetMapping\("([^"]+)"\)\s+public [^{]+\{', API)
        for path in get_routes:
            mapping = re.search(rf'@GetMapping\("{re.escape(path)}"\)\s+public [^{{]+\{{', API)[0]
            expected = set(re.findall(r'@RequestParam\(defaultValue="\d+"\)int (\w+)', mapping))
            expected |= set(re.findall(r'@RequestParam\(required=false\)[\w.]+ (\w+)', mapping))
            op = DOC["paths"][PREFIX+path]["get"]
            params = [resolve(param["$ref"]) for param in op.get("parameters", [])]
            self.assertEqual(expected, {p["name"] for p in params if p["in"] == "query"}, path)
        for name, bounds in {"Limit": (1, 100, 25), "Offset": (0, 100000, 0)}.items():
            schema = DOC["components"]["parameters"][name]["schema"]
            self.assertEqual(bounds, tuple(schema[k] for k in ("minimum", "maximum", "default")))
        op = DOC["paths"][PREFIX+"/subjects/{id}/provenance"]["get"]
        self.assertEqual("m34:search", op["x-permission"])
        page = op["responses"]["200"]["content"]["application/json"]["schema"]
        self.assertEqual("array", page["type"])
        row = resolve(page["items"]["$ref"])
        start = STORE.index("public List<Map<String,Object>> provenance(Actor actor,UUID subjectRef,int limit,int offset)")  # not provenanceSubjects
        method = STORE[start:STORE.index("public Reply placeHold", start)]
        self.assertIn('actor.require("m34:search")', method)
        columns = re.search(r'SELECT ([^;]+?) FROM medicuria_audit.evidence_events', method)[1]
        columns = re.sub(r'"\+\s*"', "", columns).split(",")
        self.assertEqual(set(columns), set(row["required"]))
        self.assertEqual(set(columns), set(row["properties"]))

    def test_hold_request_response_and_independence(self):
        for path, request_type, reply_type, status, method, guard in [
            ("/retention/holds", "PlaceHold", "PlacedHold", "201", "placeHold", "m34:hold_place"),
            ("/retention/holds/{id}/rescind", "RescindBody", "RescindedHold", "200", "rescindHold", "m34:hold_rescind"),
        ]:
            with self.subTest(path=path):
                op = DOC["paths"][PREFIX+path]["post"]
                self.assertTrue(op["requestBody"]["required"])
                schema = op["requestBody"]["content"]["application/json"]["schema"]["$ref"]
                self.assertEqual(f"#/components/schemas/{request_type}", schema)
                record = re.search(rf"public record {request_type}\(([^)]*)\)", RULES+API)[1]
                self.assertEqual({f.split()[-1] for f in record.split(",")}, set(resolve(schema)["required"]))
                self.assertEqual(guard, op["x-permission"])
                self.assertRegex(STORE, rf'public Reply {method}\([^)]*\)\s*\{{\s*actor\.require\("{guard}"\)')
                self.assertEqual(f"#/components/schemas/{reply_type}",
                                 op["responses"][status]["content"]["application/json"]["schema"]["$ref"])
                self.assertTrue({"400", "401", "403", "404", "409", "422", "503"}.issubset(op["responses"]))
        self.assertEqual("ACTIVE", SCHEMAS["PlacedHold"]["properties"]["status"]["const"])
        self.assertEqual("RESCINDED", SCHEMAS["RescindedHold"]["properties"]["status"]["const"])
        self.assertIs(False, SCHEMAS["RescindedHold"]["properties"]["recordsDisposed"]["const"])

    def test_activity_log_contract(self):
        activity = (BASE / "ActivityStore.java").read_text(encoding="utf-8")
        row = SCHEMAS["ActivityRow"]
        self.assertEqual(["eventId", "occurredAt", "actorRef", "departmentCode", "action", "outcome", "subjectRef", "source", "sourceEventId"], row["required"])
        listing = activity[activity.index("jdbc.query(\"SELECT * FROM (\""):activity.index("args.toArray()")]
        self.assertEqual(set(row["properties"]), set(re.findall(r'm\.put\("(\w+)"', listing)))
        health = activity[activity.index("public List<Map<String,Object>> health"):activity.index("what the relay reports")]
        self.assertEqual(set(SCHEMAS["SourceHealth"]["properties"]), set(re.findall(r'm\.put\("(\w+)"', health)))
        rights = ["m34:activity_all", "m34:activity_department"]
        for path in ("/activity", "/activity/export"):
            self.assertEqual(rights, DOC["paths"][PREFIX + path]["get"]["x-permission"])
        for right in rights:
            self.assertIn(f'"{right}"', RULES)
        # Every reading and export of the log is recorded, and neither the log nor a record in it can be changed through this service.
        for action in ("READ", "EXPORT", "HEALTH_READ"):
            self.assertIn(f'store.log(actor,UUID.randomUUID(),"activity",LOG,"{action}",1)', activity)
        self.assertNotRegex(activity, r"(?i)(DELETE FROM|UPDATE medicuria_audit\.(evidence_events|audit_actions))")


if __name__ == "__main__":
    unittest.main()
