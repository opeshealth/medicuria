"""M13 pharmacy (GATED BUILD, Issue #71): Spring <-> OpenAPI parity and static guards that no clinical content ships and that M22 stays separate.

Engineering evidence only. Nothing here is clinical acceptance.
"""
import importlib.util
import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SVC = ROOT / "services/pharmacy-core"
SPEC = json.loads((ROOT / "contracts/openapi/medicuria-m13-pharmacy-v1.json").read_text(encoding="utf-8"))
_spec = importlib.util.spec_from_file_location("gen_m13_openapi", ROOT / "tools/gen_m13_openapi.py")
gen = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(gen)
MAIN = "\n".join(p.read_text(encoding="utf-8") for p in (SVC / "src/main").rglob("*.java"))
MIGRATIONS = sorted((SVC / "db/migration").glob("V*.sql"))
OVERLAYS = sorted((SVC / "db/runtime-authority").glob("R*.sql"))


def strip_comments(sql):
    return re.sub(r"--[^\n]*", "", sql)


class Contract(unittest.TestCase):
    def test_committed_contract_equals_a_fresh_generation(self):
        self.assertEqual(SPEC, gen.build(), "run: python tools/gen_m13_openapi.py")

    def test_every_spring_route_is_in_the_contract(self):
        got = {(m, p) for p, ops in SPEC["paths"].items() for m in ops}
        want = {(v, gen.BASE + p) for v, p, _, _ in gen.routes()}
        self.assertEqual(got, want)
        self.assertEqual(len(got), 95)  # among the latest: opening-stock (8 routes: list, template, check, send, one, lines, printed, decision), reports/summary/day/{day}, second-person, second-person/{rule}, second-person/requests/{id}/decision, patients/{patient}/dispenses, orders/{order}/not-supplied, dispenses/{id}/given-in-error, ward-stock-uses, controlled-register, feed/stop-lifts

    def test_mappings_all_parsed(self):
        source = "\n".join((SVC / "src/main/java/org/medicuria/pharmacy" / n).read_text(encoding="utf-8") for n in ("Api.java", "SupplyApi.java", "MedicineOpeningApi.java"))
        self.assertEqual(len(re.findall(r"@(Get|Post|Put)Mapping\(", source)), len(gen.routes()))

    def test_bodies_are_closed_and_offer_no_scope(self):
        for path, ops in SPEC["paths"].items():
            for method, op in ops.items():
                if "requestBody" not in op:
                    continue
                schema = op["requestBody"]["content"]["application/json"]["schema"]
                self.assertFalse(schema["additionalProperties"], path)
                self.assertFalse({"cellId", "facilityId", "actorId", "tenantId", "status_", "reservedBy"} & set(schema["properties"]), path)

    def test_commands_require_an_idempotency_key(self):
        for path, ops in SPEC["paths"].items():
            for method, op in ops.items():
                if method != "get":
                    self.assertIn("Idempotency-Key", [p["name"] for p in op["parameters"]], path)


class SafetyGuards(unittest.TestCase):
    def test_no_timer_or_threshold_literals_in_the_services(self):
        # The one minute value is the installation setting MEDICURIA_HAND_OFF_LATE_MINUTES (handOffs.lateAfterMinutes), not a literal.
        source = MAIN.replace("Duration.ofMinutes(lateMinutes)", "")
        self.assertNotRegex(source, r"(?i)ofMinutes\(|ofHours\(|plusSeconds\(\s*\d|minusSeconds\(\s*\d")

    def test_migrations_ship_no_configuration_rows(self):
        for f in MIGRATIONS:
            self.assertNotRegex(strip_comments(f.read_text(encoding="utf-8")), r"(?i)INSERT\s+INTO\s+medicuria_pharmacy\.governed", f.name)

    def test_grants_and_policies_live_only_in_overlays(self):
        for f in MIGRATIONS:
            self.assertNotRegex(strip_comments(f.read_text(encoding="utf-8")), r"(?i)\bGRANT\s+\w+.*\bON\b|CREATE\s+POLICY", f.name)
        self.assertTrue(OVERLAYS)
        overlay = "\n".join(strip_comments(f.read_text(encoding="utf-8")) for f in OVERLAYS)
        self.assertRegex(overlay, r"FORCE ROW LEVEL SECURITY")
        self.assertNotRegex(overlay, r"(?i)GRANT[^;]*\bDELETE\b")

    def test_m22_is_never_touched(self):
        joined = MAIN + "\n".join(f.read_text(encoding="utf-8") for f in MIGRATIONS)
        self.assertNotRegex(joined, r"medicuria_operations\.|stock_movements|m22:")

    def test_production_wiring_of_the_m08_port_is_the_refusal(self):
        platform = (SVC / "src/main/java/org/medicuria/pharmacy/Platform.java").read_text(encoding="utf-8")
        adapter = (SVC / "src/main/java/org/medicuria/pharmacy/HttpReleaseAuthority.java").read_text(encoding="utf-8")
        self.assertIn("HttpReleaseAuthority.select(System::getenv", platform, "the port is chosen only by configuration")
        self.assertRegex(adapter, r"if\(config\.isEmpty\(\)\)return new ReleaseAuthority\.Unavailable\(\);", "with no configuration the wiring refuses")
        implementers = sorted(p.name for p in (SVC / "src/main").rglob("*.java") if "implements ReleaseAuthority" in p.read_text(encoding="utf-8"))
        self.assertEqual(implementers, ["HttpReleaseAuthority.java", "ReleaseAuthority.java"], "the configured M08 adapter and the refusing default are the only implementations")

    def test_gate_filter_is_ordered_before_security(self):
        self.assertIn("Ordered.HIGHEST_PRECEDENCE", MAIN)


if __name__ == "__main__":
    unittest.main()
