"""M27 mortuary: exact OpenAPI <-> Java controller/DTO parity and screen-action <-> workflow parity.

Source-contract verification only. Not runtime, legal, clinical or hospital acceptance.
"""
import re
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
JAVA = ROOT / "services/operations-core/src/main/java/org/medicuria/operations/mortuary"
CONTRACT = ROOT / "contracts/openapi/medicuria-m27-mortuary-v1.yaml"
WORKBENCH = ROOT / "apps/web/components/MortuaryWorkbench.tsx"
PREFIX = "/api/v1/operations/M27"


def controller_routes():
    src = (JAVA / "MortuaryApi.java").read_text(encoding="utf-8")
    routes = set()
    for m in re.finditer(r'@(Get|Post)Mapping\("([^"]+)"\)', src):
        routes.add((m.group(1).upper(), m.group(2)))
    return routes


def contract_routes():
    doc = yaml.safe_load(CONTRACT.read_text(encoding="utf-8"))
    routes = set()
    for path, ops in doc["paths"].items():
        for method in ops:
            if method in ("get", "post", "put", "patch", "delete"):
                routes.add((method.upper(), path.replace("/M27", "", 1)))
    return doc, routes


def record_fields(name):
    src = (JAVA / "MortuaryModels.java").read_text(encoding="utf-8")
    m = re.search(r"public record %s\(([^)]*)\)" % name, src, re.S)
    assert m, name
    parts, depth, cur = [], 0, ""
    for ch in m.group(1):  # split on top-level commas only (generic arguments such as Map<String,Long> contain commas)
        depth += (ch == "<") - (ch == ">")
        if ch == "," and depth == 0:
            parts.append(cur)
            cur = ""
        else:
            cur += ch
    parts.append(cur)
    return [p.strip().split()[-1] for p in parts if p.strip()]


class M27ContractParity(unittest.TestCase):
    def test_every_controller_route_is_in_the_contract_and_vice_versa(self):
        _, contract = contract_routes()
        self.assertEqual(controller_routes(), contract)

    def test_server_prefix_matches_controller_request_mapping(self):
        doc = yaml.safe_load(CONTRACT.read_text(encoding="utf-8"))
        src = (JAVA / "MortuaryApi.java").read_text(encoding="utf-8")
        self.assertIn('@RequestMapping("%s")' % PREFIX, src)
        self.assertEqual(doc["servers"][0]["url"] + "/M27", PREFIX.replace("/api/v1/operations", "/api/v1/operations"))

    def test_dto_properties_equal_java_record_components(self):
        doc = yaml.safe_load(CONTRACT.read_text(encoding="utf-8"))
        schemas = doc["components"]["schemas"]
        for schema, record in [("CaseView", "CaseView"), ("Intake", "Intake"), ("Change", "Change"), ("CustodyView", "CustodyView"),
                               ("ApprovalView", "ApprovalView"), ("HoldView", "HoldView"), ("AuditView", "AuditView"),
                               ("MortalityReferenceView", "MortalityReferenceView"),
                               ("SummaryView", "SummaryView"), ("ReleaseRecordView", "ReleaseRecordView")]:
            self.assertEqual(sorted(schemas[schema]["properties"]), sorted(record_fields(record)), schema)
            if schema in ("Intake", "Change"):
                self.assertIs(schemas[schema].get("additionalProperties"), False, schema + " must reject unknown fields")

    def test_every_workflow_action_is_in_the_change_enum_and_screen_map(self):
        doc = yaml.safe_load(CONTRACT.read_text(encoding="utf-8"))
        enum = set(doc["components"]["schemas"]["Change"]["properties"]["action"]["enum"])
        wf = (JAVA / "MortuaryWorkflow.java").read_text(encoding="utf-8")
        actions = set(re.search(r"enum Action \{([^}]*)\}", wf).group(1).replace(" ", "").split(","))
        self.assertEqual(enum, actions)
        ui = WORKBENCH.read_text(encoding="utf-8")
        for a in actions:
            self.assertIn('"%s"' % a, ui, a + " is not reachable from any M27 screen")

    def test_workflow_states_match_contract_state_enum(self):
        doc = yaml.safe_load(CONTRACT.read_text(encoding="utf-8"))
        enum = set(doc["components"]["schemas"]["CaseView"]["properties"]["state"]["enum"])
        wf = (JAVA / "MortuaryWorkflow.java").read_text(encoding="utf-8")
        states = set(re.search(r"enum State \{([^}]*)\}", wf).group(1).replace(" ", "").split(","))
        self.assertEqual(enum, states)


if __name__ == "__main__":
    unittest.main()
