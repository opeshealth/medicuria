"""M11 laboratory (GATED BUILD, Issue #71): handler <-> OpenAPI parity, capability / event parity with the services, and static guards that no clinical content ships.

Engineering evidence only. Nothing here is clinical acceptance, and the module stays disabled until MEDICURIA_M11_ENABLED and MEDICURIA_M11_AUTHORIZATION_REF are configured.
"""
import importlib.util
import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LAB = ROOT / "services/clinical-core/src/main/java/org/medicuria/laboratory"
SPEC = json.loads((ROOT / "contracts/openapi/medicuria-m11-laboratory-v1.json").read_text(encoding="utf-8"))
HANDLER = (LAB / "LabHttpHandler.java").read_text(encoding="utf-8")
SERVICES = {p.stem: p.read_text(encoding="utf-8") for p in LAB.glob("*.java")}
ALL_JAVA = "\n".join(SERVICES.values())
MIG = ROOT / "services/clinical-core/db/migration"
RA = ROOT / "services/clinical-core/db/runtime-authority"

_spec = importlib.util.spec_from_file_location("gen_m11_openapi", ROOT / "tools/gen_m11_openapi.py")
gen = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(gen)
FORBIDDEN_SCOPE = {"tenantId", "facilityId", "actorId", "recordedBy", "enteredBy", "verifiedBy", "orderingClinicianId", "status", "interpretation", "referencePolicyId", "criticalPolicyId", "source", "role", "capabilities"}


def ops():
    for path, methods in SPEC["paths"].items():
        for method, op in methods.items():
            yield path, method, op


class Parity(unittest.TestCase):
    def test_committed_contract_equals_a_fresh_generation_from_the_handler(self):
        self.assertEqual(SPEC, gen.build(), "run: python tools/gen_m11_openapi.py")

    def test_every_route_of_the_handler_is_in_the_contract_and_vice_versa(self):
        got = {(m.upper(), p.replace("/api/v1/clinical/lab", "")) for p, m, _ in ops()}
        want = {(m, gen.final_template(p)) for m, p, _, _ in gen.routes()}
        self.assertEqual(got, want)
        self.assertEqual(len(got), 97)  # +1 config/standard-critical-limits (V1693);  # +1 qc-levels/retire (V1691);  # +1 specimens/{id}/close (V1510);  # +1 orders/{id}/critical (V1445, 24 Dec 2026);  # +1 results/{id}/critical (V1356);  # +1 sendouts/{id}/return (V1246);  # +1 results/first/{orders} (22 Dec 2026);  # +16 of V1178/V1179; before:  # +10 send-out routes (V620), +1 orders/{id}/return (V860), +2 pending acceptance and accept (V1167)

    def test_every_request_member_is_a_closed_json_member_read_by_the_handler(self):
        for path, method, op in ops():
            if "requestBody" not in op:
                continue
            schema = op["requestBody"]["content"]["application/json"]["schema"]
            self.assertFalse(schema["additionalProperties"], path)
            self.assertTrue(set(schema["required"]) <= set(schema["properties"]), path)
            for member in schema["properties"]:
                self.assertIn('"%s"' % member, HANDLER, (path, member))
            self.assertFalse(FORBIDDEN_SCOPE & set(schema["properties"]), (path, "scope or server-derived member offered to the caller"))

    def test_commands_carry_a_command_id_except_the_idempotent_inbound_submission(self):
        for path, method, op in ops():
            if method != "post":
                continue
            required = set(op["requestBody"]["content"]["application/json"]["schema"]["required"])
            if path.endswith("/results/submissions"):
                self.assertNotIn("commandId", required)
                self.assertTrue({"sourceSystem", "sourceMessageId"} <= required, "source-attributed and idempotent per message")
            else:
                self.assertIn("commandId", required, path)

    def test_security_and_refusal_responses_everywhere(self):
        for path, method, op in ops():
            self.assertEqual(op["security"], [{"bearerAuth": []}], path)
            for code in ("400", "401", "403", "404", "503"):
                self.assertIn(code, op["responses"], (path, method, code))
            self.assertIn("module_not_authorized", op["responses"]["503"]["description"])
        self.assertEqual(SPEC["x-gated-build"]["enableFlag"], "MEDICURIA_M11_ENABLED")
        self.assertEqual(SPEC["x-gated-build"]["authorizationRef"], "MEDICURIA_M11_AUTHORIZATION_REF")

    def test_capabilities_in_the_contract_are_exactly_the_ones_the_services_demand(self):
        # guardValidator: the same right, or a job the hospital picked (lab.validatorJobs, V1644).
        used = set(re.findall(r'guard(?:Validator\(k, |\()a, "(lab:[a-z_]+)"\)', ALL_JAVA))
        # The hospital order-flow settings (V498) are served by this handler under their own, non-laboratory capability.
        if "guard(x.a(), org.medicuria.orderflow.OrderFlowSettings.CHANGE)" in ALL_JAVA:
            used.add("clinical:order_flow_settings")
        # The laboratory desk enters the paper request of an outside doctor on the order route, whose declared right stays the doctor's (V1250).
        used.discard("lab:outside_request")
        declared = {op["x-required-capability"] for _, _, op in ops()}
        self.assertEqual(used, declared)
        for _, _, op in ops():
            self.assertRegex(op["x-required-capability"], r"^(lab:[a-z_]+|clinical:order_flow_settings)$")

    def test_declared_outbox_events_are_emitted_by_the_services_and_allowed_by_the_runtime_policy(self):
        # R483 adds the patient-call event (lab.patient.called) in its own outbox policy beside the R093 list.
        policy = "\n".join((RA / f).read_text(encoding="utf-8") for f in ("R093__m11_lab_critical_reports_runtime_scope.sql", "R483__m11_lab_patient_calls_runtime_scope.sql", "R512__m11_lab_qc_equipment_settings_runtime_scope.sql", "R620__m11_lab_sendouts_runtime_scope.sql", "R860__m11_lab_order_return_runtime_scope.sql",
                     "R1167__m11_analyser_acceptance_and_phoned_critical_acknowledgement_runtime_scope.sql", "R1168__m11_lab_notices_outbox_scope.sql",
                     "R1178__m11_lab_department_work_and_settings_runtime_scope.sql", "R1179__m11_analyser_messages_runtime_scope.sql", "R1246__m11_alert_at_entry_withdrawal_and_ranges_runtime_scope.sql",
                     "R1260__m11_results_ready_notices_runtime_scope.sql", "R1445__m11_who_hears_a_critical_value_runtime_scope.sql",
                     "R1510__m11_part_ready_orders_and_closed_tests_runtime_scope.sql"))
        allowed = set(re.findall(r"'(lab\.[a-z_]+\.[a-z_]+)'", policy))
        # send-out steps name their event as the last string argument of LabSendoutService.step(...) (R620)
        event_lines = [ln for ln in ALL_JAVA.splitlines() if "outbox(" in ln or "static final String READY = " in ln or "static final String CRITICAL = " in ln or re.search(r'-> "lab[.]', ln)]
        emitted = set(re.findall(r'"(lab[.][a-z_]+[.][a-z_]+)"', "\n".join(event_lines)))
        emitted |= {re.findall(r'"(lab[.][a-z_]+[.][a-z_]+)"', ln)[-1] for ln in ALL_JAVA.splitlines() if "return step(a, command" in ln}
        declared = {e for _, _, op in ops() for e in op["x-outbox-events"]}
        self.assertTrue(declared <= emitted, declared - emitted)
        self.assertTrue(emitted <= allowed, emitted - allowed)
        self.assertTrue({"lab.critical.created", "lab.critical.escalated", "lab.report.amended"} <= declared, "events M37 consumes")

    def test_the_gate_runs_before_authentication_and_before_the_body_is_read(self):
        gate = HANDLER.index("gate.enabled()")
        self.assertLess(gate, HANDLER.index("bearer.admit"))
        self.assertLess(gate, HANDLER.index("getRequestBody"))
        self.assertIn("module_not_authorized", HANDLER)
        self.assertIn("gate.require()", ALL_JAVA)

    def test_drift_is_detected(self):
        mutated = json.loads(json.dumps(SPEC))
        first = next(op for methods in mutated["paths"].values() for m, op in methods.items() if m == "post")
        first["requestBody"]["content"]["application/json"]["schema"]["properties"]["sneaky"] = {"type": "string"}
        self.assertNotEqual(mutated, gen.build())
        self.assertEqual(SPEC, gen.build())


class NoClinicalContent(unittest.TestCase):
    def test_migrations_and_services_ship_no_configuration_rows(self):
        for f in sorted(MIG.glob("V09[0-3]__*.sql")):
            code = re.sub(r"--[^\n]*", "", f.read_text(encoding="utf-8"))
            self.assertNotRegex(code, r"(?i)\bINSERT\s+INTO\b", f.name)
            self.assertNotRegex(code, r"(?i)\bCOPY\b|\bVALUES\s*\(", f.name)
        for name, text in SERVICES.items():
            for m in re.finditer(r"INSERT INTO lab_config_versions", text):
                self.assertEqual(name, "LabConfigService", "only the maker-checker proposal path may write configuration")

    def test_no_vocabulary_threshold_or_timeout_literals_in_the_services(self):
        # Strip comments file by file: a "*/*" media type in one file must not open a comment that swallows the next file.
        code = "\n".join(re.sub(r"//[^\n]*|/\*.*?\*/", "", t, flags=re.S) for t in SERVICES.values())
        for word in ("mmol", "mg/dL", "g/L", "mEq", "potassium", "glucose", "haemoglobin", "hemoglobin", "creatinine", "sodium", "LOINC", "10*3/uL"):
            self.assertNotIn(word.lower(), code.lower(), word)
        # LabNotificationRelay and LabProgrammeRelay hold only outbox delivery lease and retry delays, not a clinical timer.
        timed = code
        for name in ("LabNotificationRelay", "LabProgrammeRelay"):
            relay = re.sub(r"//[^\n]*|/\*.*?\*/", "", SERVICES[name], flags=re.S)
            self.assertIn(relay, code)
            timed = timed.replace(relay, "")
        self.assertNotRegex(timed, r"(?i)plusSeconds\(\s*\d|ofMinutes\(|ofHours\(|ofSeconds\(", "no built-in timer or timeout")
        self.assertNotRegex(code, r"(?i)(critical|reference|normal)\w*\s*=\s*-?\d", "no built-in thresholds")

    def test_the_runtime_overlay_grants_least_privilege_and_no_delete(self):
        for f in sorted(RA.glob("R09[0-3]__*.sql")):
            t = f.read_text(encoding="utf-8")
            self.assertNotRegex(t, r"(?i)\bGRANT\s+(ALL|DELETE|TRUNCATE)\b", f.name)
            self.assertNotRegex(t, r"(?i)\bBYPASSRLS\b|\bSUPERUSER\b|\bOWNER\s+TO\b", f.name)
            self.assertNotRegex(t, r"(?i)GRANT\s+UPDATE\s+ON", f.name, )
            for m in re.finditer(r"GRANT UPDATE \(([^)]*)\)", t):
                self.assertNotRegex(m.group(1), r"value|test_code|analyte|patient|order_id|accession|entered_by|payload", f.name)

    def test_every_new_table_has_force_rls_and_a_public_revoke_and_the_audit_tool_passes(self):
        tables = []
        for f in sorted(MIG.glob("V09[0-3]__*.sql")):
            tables += re.findall(r"CREATE TABLE (\w+)", re.sub(r"--[^\n]*", "", f.read_text(encoding="utf-8")))
        self.assertEqual(len(tables), 11)
        sql = "\n".join(re.sub(r"--[^\n]*", "", f.read_text(encoding="utf-8")) for f in sorted(MIG.glob("V09[0-3]__*.sql")))
        for t in tables:
            self.assertIn("ALTER TABLE %s ENABLE ROW LEVEL SECURITY" % t, sql, t)
            self.assertIn("ALTER TABLE %s FORCE ROW LEVEL SECURITY" % t, sql, t)
            self.assertIn("REVOKE ALL ON %s FROM PUBLIC" % t, sql, t)
        spec = importlib.util.spec_from_file_location("audit_pg", ROOT / "tools/audit_postgres_migrations.py")
        audit = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(audit)
        self.assertTrue(audit.audit(MIG)["passed"])
        policies = "\n".join((RA / f).read_text(encoding="utf-8") for f in [p.name for p in RA.glob("R09[0-3]__*.sql")])
        for t in tables:
            self.assertRegex(policies, r"CREATE POLICY \w+ ON %s FOR SELECT" % t, t)

    def test_the_patient_call_table_is_append_only_force_rls_and_least_privilege(self):
        sql = re.sub(r"--[^\n]*", "", (MIG / "V483__m11_lab_patient_calls.sql").read_text(encoding="utf-8"))
        for clause in ("ALTER TABLE lab_patient_calls ENABLE ROW LEVEL SECURITY", "ALTER TABLE lab_patient_calls FORCE ROW LEVEL SECURITY", "REVOKE ALL ON lab_patient_calls FROM PUBLIC",
                       "BEFORE INSERT OR UPDATE OR DELETE ON lab_patient_calls", "append-only"):
            self.assertIn(clause, sql)
        overlay = (RA / "R483__m11_lab_patient_calls_runtime_scope.sql").read_text(encoding="utf-8")
        self.assertIn("GRANT SELECT,INSERT ON lab_patient_calls TO medicuria_clinical_runtime", overlay)
        self.assertNotRegex(overlay, r"(?i)\bGRANT\s+(ALL|DELETE|TRUNCATE|UPDATE)\b")
        self.assertIn("called_by=NULLIF(current_setting('app.actor_id',true),'')::uuid", overlay, "the caller is the bound actor")

    def test_migration_numbers_stay_inside_the_reserved_range(self):
        nums = sorted(int(p.name[1:4]) for p in MIG.glob("V09[0-9]__*.sql"))
        self.assertTrue(nums and all(90 <= n <= 99 for n in nums), nums)
        self.assertEqual(sorted(int(p.name[1:4]) for p in RA.glob("R09[0-9]__*.sql")), nums)


if __name__ == "__main__":
    unittest.main()
