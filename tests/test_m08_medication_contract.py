"""M08 contract parity: OpenAPI against the Java routes, BFF verbs, migrations and shipped-empty guarantees. Static checks; not clinical acceptance."""
import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = json.loads((ROOT / "contracts/openapi/medicuria-m08-medication-v1.json").read_text(encoding="utf-8"))
HANDLER = (ROOT / "services/clinical-core/src/main/java/org/medicuria/medication/MedicationHttpHandler.java").read_text(encoding="utf-8")
BFF = (ROOT / "apps/web/lib/medication/medication-bff.mjs").read_text(encoding="utf-8")
JAVA_DIR = ROOT / "services/clinical-core/src/main/java/org/medicuria/medication"
DB = ROOT / "services/clinical-core/db"
TICKET_DOC = ROOT / "docs/architecture/contracts/M08_RELEASE_TICKET_CONTRACT_2026-11-09.md"


def migrations():
    return sorted((DB / "migration").glob("V06*__m08_*.sql")), sorted((DB / "runtime-authority").glob("R06*__m08_*.sql"))


class Contract(unittest.TestCase):
    def test_every_order_verb_is_in_the_spec(self):
        verbs = re.search(r"ORDER_CMD=Pattern\.compile\(P\+\"orders/\(\"\+U\+\"\)/\(([a-z|\-]+)\)", HANDLER).group(1).split("|")
        self.assertEqual(len(verbs), 11)
        for verb in verbs:
            self.assertIn("/api/v1/medication/orders/{orderId}/" + verb, SPEC["paths"], verb)

    def test_every_ticket_verb_is_in_the_spec(self):
        verbs = re.search(r"TICKET_CMD=Pattern\.compile\(P\+\"release-tickets/\(\"\+U\+\"\)/\(([a-z|\-]+)\)", HANDLER).group(1).split("|")
        for verb in verbs:
            self.assertIn("/api/v1/medication/release-tickets/{ticketId}/" + verb, SPEC["paths"], verb)

    def test_every_spec_path_is_routed(self):
        for path in SPEC["paths"]:
            tail = path.replace("/api/v1/medication/", "")
            head = tail.split("/")[0]
            self.assertIn('"' + head, HANDLER.replace('P+"', '"'), path)

    def test_bff_verbs_use_spec_paths_and_capabilities(self):
        for cap, suffix in re.findall(r'cap:"(medication:[a-z:]+)",path:(?:id|\(\))=>P\+"([^"]+)"', BFF):
            matches = [p for p in SPEC["paths"] if p.replace("/api/v1/medication", "").startswith(suffix)]
            self.assertTrue(matches, suffix)
            caps = {op["x-capability"] for p in matches for op in SPEC["paths"][p].values()}
            self.assertIn(cap, caps, suffix)

    def test_request_bodies_are_closed(self):
        for path, item in SPEC["paths"].items():
            post = item.get("post")
            if post:
                self.assertFalse(post["requestBody"]["content"]["application/json"]["schema"]["additionalProperties"], path)

    def test_release_routes_are_not_exposed_to_the_browser(self):
        self.assertNotIn("release-tickets", BFF)
        self.assertNotIn("by-dispense", BFF)

    def test_ticket_contract_codes_exist_in_the_handler(self):
        section = TICKET_DOC.read_text(encoding="utf-8").split("## 7. Refusal codes")[1].split("## 8.")[0]
        for code in re.findall(r"`([a-z_]+)`", section):
            if code in ("module_not_authorized", "invalid_request", "authentication_required", "unavailable", "lock_timeout", "serialization_conflict", "release_policy_unconfigured", "rule_package_unconfigured", "safety_registry_unconfigured"):
                continue
            self.assertIn('"' + code + '"', HANDLER, code)


class Database(unittest.TestCase):
    def test_range_and_pairing(self):
        versions, overlays = migrations()
        self.assertTrue(versions and overlays)
        self.assertEqual([p.name[:4] for p in versions], ["V060", "V061", "V062", "V063", "V064", "V065"])
        self.assertEqual([p.name[1:4] for p in overlays], [p.name[1:4] for p in versions])

    def test_every_table_forces_rls_and_is_authority_free(self):
        versions, _ = migrations()
        for path in versions:
            text = re.sub(r"--[^\n]*", "", path.read_text(encoding="utf-8"))
            self.assertNotRegex(text, r"\bCREATE\s+POLICY\b|\bGRANT\s+\w+\s+ON\b", path.name)
            for table in re.findall(r"CREATE TABLE (\w+)", text):
                self.assertIn(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY", text, table)
                self.assertIn(f"REVOKE ALL ON {table} FROM PUBLIC", text, table)

    def test_no_configuration_row_is_shipped(self):
        versions, _ = migrations()
        for path in versions:
            self.assertNotRegex(path.read_text(encoding="utf-8"), r"INSERT INTO medication_governed_config", path.name)


class NoClinicalContent(unittest.TestCase):
    def test_gate_is_first_in_the_handler_and_the_shipped_factory_refuses(self):
        handle = HANDLER.split("@Override public void handle")[1]
        self.assertLess(handle.index("gate.enabled()"), handle.index("getRequestURI"))
        self.assertIn("REFUSING_DRUGS", HANDLER)
        self.assertIn("REFUSING_EVALUATOR", HANDLER)

    def test_no_drug_or_dose_literals_in_source(self):
        banned = re.compile(r"\b(paracetamol|acetaminophen|amoxicillin|penicillin|warfarin|heparin|insulin|morphine|metformin|mg/kg|milligram)\b", re.I)
        for path in list(JAVA_DIR.glob("*.java")) + [ROOT / "apps/web/components/medication/MedicationWorkbench.tsx", ROOT / "apps/web/components/medication/medication-i18n.ts"]:
            self.assertIsNone(banned.search(path.read_text(encoding="utf-8")), path.name)


if __name__ == "__main__":
    unittest.main()
