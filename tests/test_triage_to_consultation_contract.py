"""Triage -> doctor's queue -> consultation: the hand-written API contract against the handler sources.

Static checks only: nothing is built, started or called. The contract is contracts/openapi/medicuria-triage-to-consultation-v1.json.
It describes the service as it behaves. An element that is agreed but not yet built is marked
`x-status: planned-first-delivery`; since version 1.1.0 nothing is, because the first delivery is implemented.
This test proves three things:
  1. the contract is well formed and complete (every operation has its schemas, problems, permissions, retry rule);
  2. everything that is NOT marked planned agrees with the Java handlers (routes, methods, problem codes, enums, permissions,
     and the source lines that carry the rules the contract states);
  3. the planned elements are exactly the pinned list below (empty now), so a new element cannot slip in unmarked or unreviewed.
When a pinned source line changes, the test fails: read the new code, correct the contract, then pin the new line.
A running service is checked against the same contract with tools/validate_recorded_http.py.

Engineering evidence only. Nothing here is clinical acceptance.
"""
import importlib.util
import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONTRACT_PATH = ROOT / "contracts/openapi/medicuria-triage-to-consultation-v1.json"
RAW = CONTRACT_PATH.read_bytes()
SPEC = json.loads(RAW.decode("utf-8"))
JAVA = ROOT / "services/clinical-core/src/main/java/org/medicuria"
PLANNED = "planned-first-delivery"
METHODS = ("get", "put", "post", "delete", "options", "head", "patch", "trace")
RETRY = {"safe", "replay-by-command-id", "idempotent-by-natural-key", "re-read-then-retry"}


def java(relative):
    return (JAVA / relative).read_text(encoding="utf-8")


COMPOSITION = java("production/ProductionCompositionRoot.java")

# One entry per handler. `paths`: the contract paths it serves. `wired`: how the composition root mounts it.
# `also`: codes the handler answers through a variable, taken from the named sources by the given pattern.
# `not_in_contract`: codes present in the handler source that this contract deliberately does not list, with the reason.
HANDLERS = {
    "intake": {
        "source": "triage/TriageIntakeHttpHandler.java",
        "wired": 'route("triage-intake",u->TriageIntakeHttpHandler.route(u)!=null,',
        "paths": ["/triage/patients/{patientId}/cases/{caseId}/intake"],
        "also": [],
        "not_in_contract": {},
    },
    "commands": {
        "source": "triage/TriageCommandHttpHandler.java",
        "wired": 'route("triage-commands",u->TriageCommandHttpHandler.route(u)!=null,',
        "paths": ["/triage/patients/{patientId}/cases/{caseId}/commands"],
        # reply(x,409,ex.code(),...) answers the refusal constants of a routine call
        "also": [("triage/TriageRoutineCallRefused.java", r'[A-Z_]+="([a-z_]+)"'), ("triage/TriageQueueService.java", r'POLICY_NOT_CONFIGURED="([a-z_]+)"')],
        "not_in_contract": {"payment_clearance_needed": "an internal signal between the case and the gateway; the gateway turns it into a clearance answer and never returns it"},
    },
    # The case summary and its history are served by the same handler; they are described in the triage contract, not in this one.
    "triage-read": {
        "source": "triage/TriageReadHttpHandler.java",
        "wired": 'route("triage-read",u->TriageReadHttpHandler.route(u)!=null,',
        "paths": ["/triage/patients/{patientId}/cases/{caseId}/handoff", "/triage/patients/{patientId}/cases/{caseId}/assessment"],
        "also": [],
        "not_in_contract": {},
    },
    "facility-queue": {
        "source": "triage/TriageFacilityQueueHttpHandler.java",
        "wired": 'route("triage-facility-queue",u->org.medicuria.triage.TriageFacilityQueueHttpHandler.handles(u.getRawPath()),',
        "paths": ["/triage/facility-queue"],
        "also": [],
        "not_in_contract": {},
    },
    "consultation": {
        "source": "triage/ConsultationHttpHandler.java",
        "wired": 'route("triage-consultation",u->org.medicuria.triage.ConsultationHttpHandler.handles(u.getRawPath()),',
        "paths": ["/triage/consultation-points", "/triage/consultation-queue", "/triage/consultation-queue/returns", "/triage/consultation-queue/{entryId}", "/triage/consultation-queue/{entryId}/triage"],
        # refuse(x,status(code),code,...) answers the store's refusal codes and the mapped database failures
        "also": [("triage/ConsultationJdbc.java", r'Refused\("([a-z_]+)"\)'), ("triage/ConsultationEligibility.java", r'Refused\("([a-z_]+)"\)'), ("safety/SafetySql.java", r'->\s*"([a-z_]+)";')],
        "not_in_contract": {"code_in_use": "answered only when a consultation point is created, which is administration and outside this contract"},
    },
    "consultation-patients": {
        "source": "triage/ConsultationPatientSummaryHttpHandler.java",
        "wired": 'route("triage-consultation-patients",u->org.medicuria.triage.ConsultationPatientSummaryHttpHandler.handles(u.getRawPath()),',
        "paths": ["/triage/consultation-patients/{entryId}"],
        "also": [],
        "not_in_contract": {"forbidden": "this handler rewrites the store's forbidden to permission_denied before answering"},
    },
    # Reception's "Today's queue" (1.4.0): front-desk fields only, behind consultation:arrival, through the same queue store.
    "reception-queue": {
        "source": "triage/ReceptionQueueHttpHandler.java",
        # a Spring MVC controller (its own @RequestMapping): the composition root hands it to the server in the list of controllers
        "wired": "new org.medicuria.triage.ReceptionQueueHttpHandler(",
        "listed": ",receptionQueue,handOffs,restrictedRecords,directorNotes),Map.of());",
        "paths": ["/triage/reception-queue", "/triage/reception-queue/{entryId}"],
        # status(code) answers the store's database refusals mapped by SafetySql (forbidden, lock_timeout, unavailable, ...)
        "also": [("safety/SafetySql.java", r'->\s*"([a-z_]+)";')],
        "not_in_contract": {},
    },
    "provisioning": {
        "source": "longitudinal/EncounterProvisioningHttpHandler.java",
        "wired": 'route("provisioning",u->EncounterProvisioningHttpHandler.handles(u.getRawPath()),',
        "paths": ["/clinical/patients/{patientId}/encounters/{encounterId}/provision"],
        "also": [],
        "not_in_contract": {},
    },
    "encounter": {
        "source": "longitudinal/LongitudinalHttpHandler.java",
        "wired": 'route("longitudinal",u->LongitudinalHttpHandler.handles(u.getRawPath()),',
        "paths": ["/clinical/patients/{patientId}/encounters/{encounterId}/commands", "/clinical/patients/{patientId}/encounters/{encounterId}/summary",
                  "/clinical/patients/{patientId}/encounters/{encounterId}/note-index", "/clinical/patients/{patientId}/encounters/{encounterId}/notes/{noteId}"],
        "also": [],
        "not_in_contract": {"observation_quarantined": "answered only for observation operations, which are outside this contract"},
    },
}

# Every element that is agreed but not yet implemented (JSON pointers). Adding one must be a reviewed change of this list.
# Empty since 1.1.0: the first delivery is implemented and the contract describes it as it behaves.
PLANNED_POINTERS = set()
# Planned problem codes: (path, method, status) -> codes. A planned code must not exist in the handler sources yet.
PLANNED_CODES = {}
OPERATION_IDS = {
    ("post", "/triage/patients/{patientId}/cases/{caseId}/intake"): "recordTriageArrival",
    ("post", "/triage/patients/{patientId}/cases/{caseId}/commands"): "sendTriageCommand",
    ("get", "/triage/patients/{patientId}/cases/{caseId}/handoff"): "readTriageHandoff",
    ("get", "/triage/patients/{patientId}/cases/{caseId}/assessment"): "readTriageAssessment",
    ("get", "/triage/facility-queue"): "listTriageQueue",
    ("get", "/triage/consultation-points"): "listConsultationPoints",
    ("post", "/triage/consultation-queue"): "sendToConsultationPoint",
    ("get", "/triage/consultation-queue"): "listConsultationQueue",
    ("post", "/triage/consultation-queue/{entryId}"): "actOnConsultationTicket",
    ("post", "/triage/consultation-queue/returns"): "returnToConsultation",
    ("get", "/triage/consultation-queue/{entryId}/triage"): "readTriageForTicket",
    ("get", "/triage/consultation-patients/{entryId}"): "readPatientForTicket",
    ("get", "/triage/reception-queue"): "listReceptionQueue",
    ("post", "/triage/reception-queue/{entryId}"): "actOnReceptionQueueTicket",
    ("post", "/clinical/patients/{patientId}/encounters/{encounterId}/provision"): "provisionEncounter",
    ("post", "/clinical/patients/{patientId}/encounters/{encounterId}/commands"): "sendEncounterNoteCommand",
    ("get", "/clinical/patients/{patientId}/encounters/{encounterId}/summary"): "readEncounterSummary",
    ("get", "/clinical/patients/{patientId}/encounters/{encounterId}/note-index"): "listEncounterNotes",
    ("get", "/clinical/patients/{patientId}/encounters/{encounterId}/notes/{noteId}"): "readEncounterNote",
}


# ---- helpers

def ops(spec=SPEC):
    for path, item in spec["paths"].items():
        for method in METHODS:
            if isinstance(item.get(method), dict):
                yield path, method, item[method]


def deref(node, spec=SPEC):
    """Follow local $refs on a contract object. Raises KeyError when a reference does not resolve."""
    hops = 0
    while isinstance(node, dict) and "$ref" in node and node["$ref"].startswith("#/"):
        target = spec
        for part in node["$ref"][2:].split("/"):
            target = target[part.replace("~1", "/").replace("~0", "~")]
        node, hops = target, hops + 1
        assert hops < 20, "reference loop"
    return node


def refs(node):
    if isinstance(node, dict):
        for key, value in node.items():
            if key == "$ref" and isinstance(value, str):
                yield value
            else:
                yield from refs(value)
    elif isinstance(node, list):
        for value in node:
            yield from refs(value)


def planned_pointers(node, pointer=""):
    if isinstance(node, dict):
        if node.get("x-status") == PLANNED:
            yield pointer
        for key, value in node.items():
            yield from planned_pointers(value, pointer + "/" + key.replace("~", "~0").replace("/", "~1"))
    elif isinstance(node, list):
        for index, value in enumerate(node):
            yield from planned_pointers(value, pointer + "/" + str(index))


def strip_planned(node):
    """The contract as it is today: planned objects removed, planned enum values removed. Mirrors tools/validate_recorded_http.py."""
    def planned(value):
        return isinstance(value, dict) and value.get("x-status") == PLANNED
    if isinstance(node, list):
        return [strip_planned(v) for v in node if not planned(v)]
    if not isinstance(node, dict):
        return node
    out = {k: strip_planned(v) for k, v in node.items() if not planned(v)}
    values = node.get("x-planned-values")
    if planned(values) and isinstance(out.get("enum"), list):
        out["enum"] = [v for v in out["enum"] if v not in values["values"]]
    return out


TODAY = strip_planned(SPEC)


def problem(response, spec=SPEC):
    """(status const, code enum) of a problem response, or None when the response is not Problem-typed."""
    schema = (deref(response, spec).get("content") or {}).get("application/json", {}).get("schema")
    if not isinstance(schema, dict) or not isinstance(schema.get("allOf"), list):
        return None
    if {"$ref": "#/components/schemas/Problem"} not in schema["allOf"]:
        return None
    narrowed = [part.get("properties", {}) for part in schema["allOf"] if "properties" in part]
    if len(narrowed) != 1 or "const" not in narrowed[0].get("status", {}) or not narrowed[0].get("code", {}).get("enum"):
        return None
    return narrowed[0]["status"]["const"], list(narrowed[0]["code"]["enum"])


def call_arguments(source, names=("reply", "fail", "refuse", "reject")):
    """The argument text of every call `name(x, ...)` in a Java source, with nested parentheses kept together."""
    for match in re.finditer(r"\b(?:%s)\(x," % "|".join(names), source):
        depth, i, quoted = 1, match.end(), False
        while i < len(source) and depth:
            c = source[i]
            if quoted:
                if c == "\\":
                    i += 1
                elif c == '"':
                    quoted = False
            elif c == '"':
                quoted = True
            elif c == "(":
                depth += 1
            elif c == ")":
                depth -= 1
            i += 1
        yield source[match.end():i - 1]


CODE = re.compile(r'"([a-z][a-z_]{2,63})"')


def emitted_codes(source):
    """Every problem code a handler source can answer with a literal: reply/fail/refuse/reject calls and the code->status switch."""
    found = set()
    for arguments in call_arguments(source):
        found.update(CODE.findall(arguments))
    for arm in re.finditer(r'case ((?:"[a-z_]+",?)+)->\s*[1-5]\d\d\s*;', source):
        found.update(CODE.findall(arm.group(1)))
    return found


def literal_pairs(source):
    """(status, code) for every call that answers a literal status with a literal code."""
    return {(int(s), c) for arguments in call_arguments(source) for s, c in re.findall(r'^\s*([1-5]\d\d)\s*,\s*"([a-z_]+)"', arguments)}


def handler_codes(entry):
    found = emitted_codes(java(entry["source"]))
    for relative, pattern in entry["also"]:
        found.update(re.findall(pattern, java(relative)))
    return found


def contract_codes(entry, spec=SPEC):
    found = set()
    for path in entry["paths"]:
        item = spec["paths"][path]
        found.add(item["x-method-not-allowed"]["code"])
        for method in METHODS:
            for response in (item.get(method) or {}).get("responses", {}).values():
                typed = problem(response, spec)
                if typed:
                    found.update(typed[1])
    return found


def java_route_patterns(source):
    """The route expressions of a handler: regular-expression literals and PATH constants that start with /api/v1/."""
    constant = re.search(r'String U="([^"]+)";', source)
    if constant:
        source = source.replace('"+U+"', constant.group(1))
    found = []
    for literal in re.findall(r'"((?:[^"\\]|\\.)*)"', source):
        if literal.lstrip("^").startswith("/api/v1/"):
            found.append(re.compile(literal.replace("\\\\", "\\")))
    return found


def sample(template):
    """A concrete request path for a contract path template."""
    prefix = re.sub(r"^[a-z]+://[^/]+", "", SPEC["servers"][0]["url"])
    counter = iter(range(1, 20))
    return prefix + re.sub(r"\{[^}]+\}", lambda _: "00000000-0000-4000-8000-%012x" % next(counter), template)


def enum_constants(source, name):
    body = re.search(r"enum\s+%s\s*\{([^}]*)\}" % name, source).group(1)
    return re.findall(r"\b[A-Z][A-Z_]+\b", body.split(";")[0])


def descriptions(node):
    if isinstance(node, dict):
        for key, value in node.items():
            if key in ("description", "summary", "afterLostReply", "condition", "when", "patientAccess") and isinstance(value, str):
                yield value
            else:
                yield from descriptions(value)
    elif isinstance(node, list):
        for value in node:
            yield from descriptions(value)


# ---- 1. the contract is well formed and complete

class Shape(unittest.TestCase):
    def test_file_is_utf8_json_with_lf_line_endings(self):
        # The file is committed with LF endings. A Windows checkout with core.autocrlf rewrites them as CRLF, so a CR is accepted
        # only as part of CRLF, and never mixed with bare LF.
        self.assertFalse(RAW.startswith(b"\xef\xbb\xbf"))
        text = RAW.replace(b"\r\n", b"\n")
        self.assertNotIn(b"\r", text)
        self.assertIn(RAW.count(b"\r\n"), (0, RAW.count(b"\n")), "mixed line endings")
        self.assertTrue(text.endswith(b"}\n"))

    def test_it_is_openapi_3_1_0_version_1_4_0_under_api_v1(self):
        self.assertEqual(SPEC["openapi"], "3.1.0")
        self.assertEqual(SPEC["info"]["version"], "1.10.0")
        self.assertEqual(len(SPEC["servers"]), 1)
        self.assertTrue(SPEC["servers"][0]["url"].endswith("/api/v1"))
        self.assertEqual(SPEC["components"]["securitySchemes"]["bearerAuth"], {**SPEC["components"]["securitySchemes"]["bearerAuth"], "type": "http", "scheme": "bearer"})
        self.assertEqual(SPEC["security"], [{"bearerAuth": []}])

    def test_the_changelog_names_every_version_and_states_the_behaviour_changes(self):
        log = SPEC["x-changelog"]
        self.assertEqual([entry["version"] for entry in log], ["1.10.0", "1.9.0", "1.8.0", "1.7.0", "1.6.0", "1.5.0", "1.4.0", "1.3.0", "1.2.0", "1.1.0", "1.0.0"])
        self.assertEqual(log[0]["version"], SPEC["info"]["version"], "a new version needs its changelog entry, first in the list")
        self.assertIn("x-changelog", SPEC["info"]["description"])
        self.assertIn("no member and no problem code was removed", log[0]["summary"])
        self.assertIn("no member and no problem code was removed", log[1]["summary"])
        self.assertIn("no member and no problem code was removed", log[2]["summary"])
        self.assertIn("no member and no problem code was removed", log[3]["summary"])
        self.assertIn("no member and no problem code was removed", log[4]["summary"])
        self.assertIn("no member and no problem code was removed", log[5]["summary"])
        self.assertIn("no member and no problem code was removed", log[6]["summary"])
        self.assertIn("no member and no problem code was removed", log[7]["summary"])
        changes = " ".join(log[9]["Behaviour changes"])
        for stated in ("START and COMPLETE", "triage:receive", "permission_denied", "one live ticket", "in_consultation", "already_consulted"):
            self.assertIn(stated, changes)

    def test_the_operations_are_exactly_the_nineteen_of_the_workflow(self):
        self.assertEqual({(m, p): o.get("operationId") for p, m, o in ops()}, OPERATION_IDS)
        self.assertEqual(len(set(OPERATION_IDS.values())), 19)
        self.assertEqual({p for e in HANDLERS.values() for p in e["paths"]}, set(SPEC["paths"]))

    def test_every_reference_resolves_with_and_without_the_planned_elements(self):
        for name, spec in (("full", SPEC), ("today", TODAY)):
            for ref in sorted(set(refs(spec))):
                with self.subTest(contract=name, ref=ref):
                    self.assertTrue(ref.startswith("#/"), "only references inside the document are allowed")
                    try:
                        deref({"$ref": ref}, spec)
                    except KeyError as missing:
                        self.fail("unresolved reference %s (%s)" % (ref, missing))

    def test_every_operation_has_a_success_schema_and_typed_problems(self):
        for path, method, op in ops():
            with self.subTest(op=op.get("operationId")):
                responses = op["responses"]
                successes = [s for s in responses if s.startswith("2")]
                self.assertTrue(successes, "no success response")
                for status in successes:
                    response = deref(responses[status])
                    self.assertIn("schema", response["content"]["application/json"], status)
                    self.assertTrue(response.get("description"))
                for status, response in responses.items():
                    self.assertRegex(status, r"^[1-5]\d\d$", "explicit statuses only")
                    self.assertEqual(deref(deref(response)["headers"]["X-Request-ID"]), SPEC["components"]["headers"]["X-Request-ID"], status)
                    if status[0] in "45":
                        typed = problem(response)
                        self.assertIsNotNone(typed, "%s is not Problem-typed with a status and a code list" % status)
                        self.assertEqual(typed[0], int(status))
                        self.assertEqual(len(typed[1]), len(set(typed[1])))
                self.assertTrue({"401", "503"} <= set(responses), "every operation can answer 401 and 503")

    def test_the_problem_schema_is_the_two_field_body(self):
        schema = SPEC["components"]["schemas"]["Problem"]
        self.assertEqual(set(schema["properties"]), {"status", "code"})
        self.assertEqual(sorted(schema["required"]), ["code", "status"])
        self.assertIs(schema["additionalProperties"], False)
        self.assertIn('"{\\"status\\":"+status+",\\"code\\":\\""+code+"\\"}"', java("http/ClinicalResponse.java").replace(" ", ""))

    def test_every_operation_states_permissions_retry_and_for_writes_state_changes(self):
        for path, method, op in ops():
            with self.subTest(op=op.get("operationId")):
                capabilities = op.get("x-required-capabilities")
                self.assertIsInstance(capabilities, dict)
                self.assertTrue({"allOf", "anyOf", "byAction", "conditional"} & set(capabilities), "no permission is named")
                self.assertTrue(capabilities.get("patientAccess") or op["operationId"] == "listConsultationPoints")
                retry = op.get("x-retry")
                self.assertIsInstance(retry, dict)
                self.assertIn(retry["strategy"], RETRY)
                self.assertRegex(retry["afterLostReply"], r"^[A-Z].{20,}\.$")
                if "planned" in retry:
                    self.assertEqual(retry["planned"]["x-status"], PLANNED)
                    self.assertIn(retry["planned"]["strategy"], RETRY)
                    self.assertTrue(retry["planned"]["afterLostReply"].endswith("."))
                if method == "get":
                    self.assertEqual(retry["strategy"], "safe")
                    self.assertNotIn("x-state-transitions", op)
                    self.assertNotIn("requestBody", op)
                else:
                    self.assertNotEqual(retry["strategy"], "safe")
                    transitions = op.get("x-state-transitions")
                    self.assertTrue(transitions, "a write must list its state changes")
                    for transition in transitions:
                        self.assertTrue(transition["resource"] and transition["from"] and transition["to"])

    def test_every_operation_has_one_realistic_example_per_body(self):
        for path, method, op in ops(TODAY):
            with self.subTest(op=op.get("operationId")):
                if "requestBody" in op:
                    self.assertTrue(op["requestBody"]["content"]["application/json"].get("examples"), "no request example that is valid today")
                main = deref(op["responses"]["201" if "201" in op["responses"] else "200"], TODAY)
                self.assertTrue(main["content"]["application/json"].get("examples"), "no example of the main success answer")

    def test_examples_use_synthetic_identifiers_only(self):
        text = json.dumps([m.get("examples") for _, _, o in ops() for m in
                           [o.get("requestBody", {}).get("content", {}).get("application/json", {})] +
                           [deref(r).get("content", {}).get("application/json", {}) for r in o["responses"].values()]])
        uuid = r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
        found = re.findall(uuid, text)
        self.assertGreater(len(found), 40)
        for value in found:
            self.assertRegex(value, r"^00000000-0000-4000-8000-0000[0-9a-f]{8}$")
        # the one documented invented hospital patient number, whole and exactly; any other number of that form is still refused
        self.assertNotRegex(re.sub(uuid, "", text).replace('"SPH-0000123"', '""'), r"@|\+237|\b\d{7,}\b", "no e-mail address, phone number or real-looking number in an example")

    def test_fixed_objects_are_closed(self):
        open_on_purpose = {"/components/schemas/Note/properties/sections", "/components/schemas/PatientForDoctor/properties/addresses/items"}

        def walk(node, pointer):
            if isinstance(node, dict):
                if node.get("type") == "object" and isinstance(node.get("properties"), dict):
                    with self.subTest(schema=pointer):
                        if pointer in open_on_purpose:
                            self.assertIsInstance(node.get("additionalProperties"), dict)
                        else:
                            self.assertIs(node.get("additionalProperties"), False, "an object with fixed members must be closed")
                for key, value in node.items():
                    walk(value, pointer + "/" + key)
            elif isinstance(node, list):
                for index, value in enumerate(node):
                    walk(value, pointer + "/" + str(index))
        walk(SPEC["components"]["schemas"], "/components/schemas")

    def test_descriptions_are_plain_language_without_internal_module_codes(self):
        for text in descriptions(SPEC):
            self.assertNotRegex(text, r"\bM\d{2}\b", text[:80])
            self.assertNotRegex(text, r"\b(?:Jdbc|HttpHandler|RLS|SQLState|IllegalStateException|IllegalArgumentException|SecurityException)\b", text[:80])
        for path, method, op in ops():
            self.assertTrue(op.get("summary") and op.get("description") and op.get("tags"), op["operationId"])

    def test_examples_validate_against_their_schemas(self):
        try:
            import jsonschema  # noqa: F401
        except ImportError:
            self.skipTest("jsonschema is not installed")
        loaded = importlib.util.spec_from_file_location("validate_recorded_http", ROOT / "tools/validate_recorded_http.py")
        tool = importlib.util.module_from_spec(loaded)
        loaded.loader.exec_module(tool)
        full, today = tool.Contract(SPEC), tool.Contract(SPEC, today=True)
        self.assertEqual(today.doc, TODAY, "the validator and this test must agree on what 'today' is")
        checked = 0
        for path, method, op in ops():
            bodies = [("request", op.get("requestBody", {}).get("content", {}).get("application/json"))]
            bodies += [("response " + status, deref(response).get("content", {}).get("application/json")) for status, response in op["responses"].items()]
            for where, media in bodies:
                for name, example in ((media or {}).get("examples") or {}).items():
                    with self.subTest(op=op["operationId"], where=where, example=name):
                        self.assertEqual(full.errors(media["schema"], example["value"], where), [])
                        today_errors = today.errors(strip_planned(media["schema"]), example["value"], where)
                        if example.get("x-status") == PLANNED:
                            self.assertTrue(today_errors, "a planned example must not already be valid today")
                        else:
                            self.assertEqual(today_errors, [], "an unmarked example must be valid for the service as it is today")
                        checked += 1
        self.assertGreaterEqual(checked, 35)
        # each new answer shape has its example, so a recorded-traffic reader sees one of every kind
        for path, method, status, names in (
                ("/triage/patients/{patientId}/cases/{caseId}/commands", "post", "200", {"recorded", "signedAndQueued", "signedAndHeld", "signedNotSent"}),
                ("/triage/patients/{patientId}/cases/{caseId}/handoff", "get", "200", {"heldForPayment", "queued", "inConsultation", "consulted", "none"}),
                ("/triage/patients/{patientId}/cases/{caseId}/assessment", "get", "200", {"withCorrection"}),
                ("/triage/consultation-queue", "post", "200", {"alreadyThere", "moved", "checkInKeepsStaffChoice"}),
                ("/triage/consultation-queue", "get", "200", {"oneWaiting", "mineInConsultation"}),
                ("/triage/consultation-queue/{entryId}", "post", "200", {"started", "startRepeated", "startedWithoutVisit"})):
            self.assertEqual(set(SPEC["paths"][path][method]["responses"][status]["content"]["application/json"]["examples"]), names, path)


# ---- 2. what is not marked planned agrees with the handlers

class Routes(unittest.TestCase):
    def test_every_handler_is_mounted_in_the_production_composition_root(self):
        for name, entry in HANDLERS.items():
            with self.subTest(handler=name):
                self.assertEqual(COMPOSITION.count(entry["wired"]), 1)
                if "listed" in entry:
                    self.assertEqual(COMPOSITION.count(entry["listed"]), 1)

    def test_every_contract_path_is_a_route_of_its_handler(self):
        for name, entry in HANDLERS.items():
            patterns = java_route_patterns(java(entry["source"]))
            self.assertTrue(patterns, name)
            for path in entry["paths"]:
                with self.subTest(path=path):
                    self.assertFalse(SPEC["paths"][path].get("x-status"), "a planned path cannot be checked against today's routes")
                    self.assertTrue(any(p.fullmatch(sample(path)) for p in patterns), "%s is not a route of %s" % (sample(path), entry["source"]))
                    self.assertFalse(any(p.fullmatch(sample(path) + "/x") for p in patterns))

    def test_no_contract_path_is_claimed_by_another_handler_of_the_workflow(self):
        for name, entry in HANDLERS.items():
            for other, their in HANDLERS.items():
                if other == name:
                    continue
                for path in their["paths"]:
                    self.assertFalse(any(p.fullmatch(sample(path)) for p in java_route_patterns(java(entry["source"]))), (name, path))

    def test_the_methods_and_the_405_answer_match_each_handler(self):
        gate = {
            "intake": ('if(!"POST".equals(x.getRequestMethod())){reply(x,405,"invalid_request",requestId);return;}', {"post"}, "invalid_request"),
            "commands": ('if(!"POST".equals(x.getRequestMethod()))return 405;', {"post"}, "invalid_request"),
            "triage-read": ('if(!"GET".equals(x.getRequestMethod()))return 405;', {"get"}, "invalid_request"),
            "facility-queue": ('if(!"GET".equals(x.getRequestMethod())){fail(x,405,"method_not_allowed",rid);return;}', {"get"}, "method_not_allowed"),
            "consultation": ('if(read?point!=null||entry!=null&&!clinical:!"POST".equals(method)||resolve||candidates||clinical||"my-stages".equals(home)||home!=null&&home.startsWith("earlier-visits/")||read&&"returns".equals(home)){refuse(x,405,"method_not_allowed",rid);return;}', None, "method_not_allowed"),
            "consultation-patients": ('if(!"GET".equals(x.getRequestMethod())){refuse(x,405,"method_not_allowed",rid);return;}', {"get"}, "method_not_allowed"),
            "reception-queue": ('if(read?entry!=null:!"POST".equals(method)||entry==null){refuse(x,405,"method_not_allowed",rid);return;}', None, "method_not_allowed"),
            "provisioning": ('if(!x.getRequestMethod().equals("POST")){reply(x,405,"method_not_allowed",rid);return;}', {"post"}, "method_not_allowed"),
            "encounter": ('if(!exchange.getRequestMethod().equals(write?"POST":"GET"))return 405;', None, "invalid_request"),
        }
        expected = {
            "/triage/consultation-points": {"get"},  # POST creates a point: declared as outside this contract
            "/triage/consultation-queue": {"get", "post"},
            "/triage/consultation-queue/{entryId}": {"post"},
            "/triage/consultation-queue/returns": {"post"},
            "/triage/consultation-queue/{entryId}/triage": {"get"},
            "/triage/reception-queue": {"get"},
            "/triage/reception-queue/{entryId}": {"post"},
            "/clinical/patients/{patientId}/encounters/{encounterId}/commands": {"post"},
            "/clinical/patients/{patientId}/encounters/{encounterId}/summary": {"get"},
            "/clinical/patients/{patientId}/encounters/{encounterId}/note-index": {"get"},
            "/clinical/patients/{patientId}/encounters/{encounterId}/notes/{noteId}": {"get"},
        }
        for name, entry in HANDLERS.items():
            line, methods, code = gate[name]
            self.assertIn(line, java(entry["source"]), name)
            for path in entry["paths"]:
                with self.subTest(path=path):
                    item = SPEC["paths"][path]
                    self.assertEqual({m for m in METHODS if m in item}, methods or expected[path])
                    self.assertEqual({k: item["x-method-not-allowed"][k] for k in ("status", "code")}, {"status": 405, "code": code})
                    self.assertFalse(any(s == "405" for m in METHODS for s in (item.get(m) or {}).get("responses", {})), "405 is documented once, on the path")
        self.assertEqual(SPEC["paths"]["/triage/consultation-points"]["x-method-not-allowed"]["methodsOutsideThisContract"], ["POST"])
        # the two envelope handlers answer every envelope refusal, 405 included, with invalid_request
        self.assertIn('int invalid=envelope(x);if(invalid!=0){reply(x,invalid,"invalid_request",requestId);return;}', java("triage/TriageCommandHttpHandler.java"))
        self.assertIn('int invalid=envelope(x,route);if(invalid!=0){reject(x,invalid,"invalid_request",requestId);return;}', java("longitudinal/LongitudinalHttpHandler.java"))


class ProblemCodes(unittest.TestCase):
    def test_the_contract_lists_every_code_each_handler_can_answer(self):
        for name, entry in HANDLERS.items():
            with self.subTest(handler=name):
                in_source = handler_codes(entry)
                self.assertTrue(set(entry["not_in_contract"]) <= in_source, "an exclusion names a code the handler no longer has")
                missing = in_source - set(entry["not_in_contract"]) - contract_codes(entry)
                self.assertEqual(missing, set(), "codes in %s that the contract does not list" % entry["source"])

    def test_every_unplanned_code_of_the_contract_exists_in_its_handler(self):
        for name, entry in HANDLERS.items():
            with self.subTest(handler=name):
                invented = contract_codes(entry, TODAY) - handler_codes(entry)
                self.assertEqual(invented, set(), "codes the contract claims for today that %s cannot answer" % entry["source"])

    def test_every_literal_status_and_code_of_a_handler_is_documented_with_that_status(self):
        # statuses that only a request with a body can receive, and statuses of operations outside this contract
        body_only = {413, 415}
        for name, entry in HANDLERS.items():
            pairs = literal_pairs(java(entry["source"]))
            self.assertTrue(pairs, name)
            for status, code in sorted(pairs):
                if code in entry["not_in_contract"]:
                    continue
                with self.subTest(handler=name, status=status, code=code):
                    if status == 405:
                        self.assertTrue(all(SPEC["paths"][p]["x-method-not-allowed"]["code"] == code for p in entry["paths"]))
                        continue
                    documented = []
                    for path in entry["paths"]:
                        for method in METHODS:
                            op = SPEC["paths"][path].get(method)
                            if not op or (status in body_only and "requestBody" not in op):
                                continue
                            typed = problem(op["responses"][str(status)]) if str(status) in op["responses"] else None
                            documented.append((op["operationId"], bool(typed and code in typed[1])))
                    self.assertTrue(documented)
                    absent = [op for op, ok in documented if not ok]
                    # a status that depends on the operation (422 and 409 on reads, 404 on the point list) is checked by the per-operation tests below
                    if name in ("consultation", "encounter") and status in (404, 409, 422):
                        self.assertTrue(any(ok for _, ok in documented))
                    else:
                        self.assertEqual(absent, [], "%d %s is not documented for these operations" % (status, code))

    def test_statuses_today_are_documented_as_they_are_not_as_they_should_be(self):
        def codes(path, method, status, spec=TODAY):
            return set(problem(spec["paths"][path][method]["responses"][status], spec)[1])
        intake, commands = "/triage/patients/{patientId}/cases/{caseId}/intake", "/triage/patients/{patientId}/cases/{caseId}/commands"
        # a stale revision is 412 on a triage command and 409 on a queue ticket
        self.assertEqual(codes(commands, "post", "412"), {"stale_revision"})
        self.assertIn("stale_revision", codes("/triage/consultation-queue/{entryId}", "post", "409"))
        self.assertNotIn("412", SPEC["paths"]["/triage/consultation-queue/{entryId}"]["post"]["responses"])
        self.assertIn('reply(x,ex.staleRevision()?412:409,ex.staleRevision()?"stale_revision":"state_conflict",requestId)', java("triage/TriageCommandHttpHandler.java"))
        # arrival never answers 412, and answers 201 then 200 on a repeat
        self.assertNotIn("412", SPEC["paths"][intake]["post"]["responses"])
        self.assertEqual({s for s in SPEC["paths"][intake]["post"]["responses"] if s.startswith("2")}, {"200", "201"})
        self.assertIn("result.replay()?200:201", java("triage/TriageIntakeHttpHandler.java").replace(" ", ""))
        # the wrong content type: invalid_request on the envelope handlers, unsupported_media_type on the queue
        self.assertEqual(codes(commands, "post", "415"), {"invalid_request"})
        self.assertEqual(codes("/triage/consultation-queue", "post", "415"), {"unsupported_media_type"})
        # provisioning answers `unavailable`, every other handler `service_unavailable`
        provision = "/clinical/patients/{patientId}/encounters/{encounterId}/provision"
        self.assertEqual(codes(provision, "post", "503"), {"unavailable"})
        self.assertEqual(codes(provision, "post", "409"), {"patient_merged", "patient_deceased", "state_conflict"})
        self.assertEqual(set(SPEC["paths"][provision]["post"]["responses"]), {"201", "400", "401", "404", "409", "503"})
        # the patient view rewrites forbidden to permission_denied and every other failure to service_unavailable
        self.assertEqual(codes("/triage/consultation-patients/{entryId}", "get", "403"), {"permission_denied"})
        self.assertEqual(codes("/triage/consultation-patients/{entryId}", "get", "503"), {"service_unavailable"})
        # the routine-call refusals belong to the triage command only
        self.assertEqual(codes(commands, "post", "409"), {"state_conflict", "first_look_required", "payment_not_cleared", "payment_clearance_unavailable", "payment_policy_not_configured", "consultation_fee_not_configured"})
        # the queue's code -> status table
        table = dict(re.findall(r'case ((?:"[a-z_]+",?)+)->(\d{3});', java("triage/ConsultationHttpHandler.java")))
        status_of = {c: int(s) for arm, s in table.items() for c in CODE.findall(arm)}
        self.assertEqual(status_of, {"permission_denied": 403, "forbidden": 403, "not_found": 404, "code_in_use": 409, "command_id_reused": 409, "conflict": 409, "stale_revision": 409,
                                     "state_conflict": 409, "point_inactive": 409, "serialization_conflict": 409, "in_consultation": 409, "already_consulted": 409, "started_by_colleague": 409,
                                     "invalid_request": 422, "constraint_violation": 422})
        for path in HANDLERS["consultation"]["paths"]:
            for method in ("get", "post"):
                for status, response in (SPEC["paths"][path].get(method) or {}).get("responses", {}).items():
                    typed = problem(response)
                    if typed and int(status) in (403, 409, 422):
                        for code in typed[1]:
                            if code not in PLANNED_CODES.get((path, method, status), ()):
                                self.assertEqual(status_of[code], int(status), (path, method, code))
                    if typed and status == "503":
                        self.assertFalse(set(typed[1]) & set(status_of), "a mapped code cannot be a 503")

    def test_planned_codes_are_marked_and_today_s_codes_are_not(self):
        marked = {}
        for path, method, op in ops():
            for status, response in op["responses"].items():
                schema = (deref(response).get("content") or {}).get("application/json", {}).get("schema", {})
                for part in schema.get("allOf", []):
                    values = part.get("properties", {}).get("code", {}).get("x-planned-values")
                    if values:
                        self.assertEqual(values["x-status"], PLANNED)
                        self.assertTrue(set(values["values"]) <= set(part["properties"]["code"]["enum"]))
                        marked[(path, method, status)] = set(values["values"])
        self.assertEqual(marked, PLANNED_CODES)
        queue_sources = java("triage/ConsultationHttpHandler.java") + java("triage/ConsultationJdbc.java") + java("triage/ConsultationEligibility.java")
        for codes in PLANNED_CODES.values():
            for code in codes:
                self.assertNotIn('"%s"' % code, queue_sources, "this code exists now: remove its planned mark")

    def test_the_one_ticket_and_command_codes_belong_to_the_operations_that_raise_them(self):
        def codes(path, method="post", status="409"):
            return set(problem(SPEC["paths"][path][method]["responses"][status])[1])
        store, eligibility = java("triage/ConsultationJdbc.java"), java("triage/ConsultationEligibility.java")
        # sending a patient: refused by the eligibility check in front of the store, and by the store itself
        self.assertEqual(codes("/triage/consultation-queue"), {"in_consultation", "already_consulted", "point_inactive", "conflict", "serialization_conflict"})
        self.assertIn('if(live.isPresent()&&live.get().state().equals("IN_CONSULTATION")&&!live.get().pointId().equals(e.pointId()))throw new ConsultationJdbc.Refused("in_consultation");', eligibility)
        self.assertIn('if(elsewhere.state().equals("IN_CONSULTATION"))throw new Refused("in_consultation");', store)
        # already_consulted: a triage case that has a completed ticket is not queued, moved or refreshed again. Asked once, used on the three paths.
        seen = "boolean seen=e.triageCaseId()!=null&&SafetySql.one(c,\"SELECT 1 FROM consultation_queue_entries WHERE patient_id=? AND triage_case_id=? AND state='COMPLETED' LIMIT 1\",r->1,e.patient(),e.triageCaseId()).isPresent();"
        self.assertEqual((store.count(seen), store.count('if(seen)throw new Refused("already_consulted");')), (1, 3))
        self.assertIn("is not queued, moved or refreshed again", SPEC["paths"]["/triage/consultation-queue"]["post"]["description"])
        # acting on a ticket: the same command identifier with a different request is refused; the identical request gets the first answer
        self.assertEqual(codes("/triage/consultation-queue/{entryId}"), {"stale_revision", "state_conflict", "command_id_reused", "conflict", "serialization_conflict", "started_by_colleague", "point_inactive"})
        reused = 'if(!entryId.equals(p[0])||!digest.equals(p[1]))throw new Refused("command_id_reused");'
        stale = 'if((int)row[1]!=expected)throw new Refused("stale_revision");'
        self.assertEqual((store.count(reused), store.count(stale)), (1, 1))
        self.assertIn("return new Acted(entryId,(String)p[2],(int)p[3],(UUID)p[4],true);", store)
        # the receipt is looked up before the revision is compared: a repeat is answered although the revision has moved on,
        # and without a command identifier the same repeat is a stale revision
        self.assertLess(store.index(reused), store.index(stale))
        # what makes two requests the same: ticket, action, expected revision, reason and the person
        self.assertIn('TriageAudit.hash("consultation-queue-v1|"+entryId+"|"+action+"|"+expected+"|"+(reason==null?"":reason.length()+":"+reason)+"|"+a.actorId())', store)
        description = SPEC["paths"]["/triage/consultation-queue/{entryId}"]["post"]["description"]
        self.assertIn("same ticket, action, expectedRevision, reason, pointId and seenCriticalResults, by the same person", description)
        # the same identifier sent for two tickets at the same moment: the second receipt is not stored, and the answer is the same refusal
        self.assertIn('+"VALUES (?,?,?,?,?,?,?,?,?::uuid,?,?) ON CONFLICT (tenant_id,facility_id,command_id) DO NOTHING",', store)
        self.assertIn('==0)throw new Refused("command_id_reused");', store)
        # a repeat is answered from the receipt before permission and assignment are looked at again, and only to the person who sent the
        # first request: the receipt must match the identifier, the ticket, the request and that person
        handler = java("triage/ConsultationHttpHandler.java")
        repeat = "var repeat=db.replayed(a,entryId,action,expected,reason,target,seen,command);"
        self.assertEqual(handler.count(repeat), 1)
        self.assertLess(handler.index(repeat), handler.index('if(clinicians)need(a,"triage:receive");else need(a,"triage:queue","triage:receive");'))
        self.assertIn("WHERE command_id=? AND entry_id=? AND request_digest=? AND actor_id=?", store)
        self.assertIn("command,entryId,requestDigest(a,entryId,action,expected,digestReason(reason,target,seen)),a.actorId()));", store)
        # the target point and the critical results confirmed as seen are part of what makes two requests the same
        self.assertIn('String said=target==null?reason:"to "+target+"|"+(reason==null?"":reason);', store)
        self.assertIn('return seen.isEmpty()?said:"seen "+seen.stream().sorted()', store)
        self.assertIn("A repeat is answered before the caller's permission and assignment are looked at again", description)
        # only a removal leaves its reason on the ticket
        self.assertIn("end_reason=CASE WHEN ? THEN ?::text ELSE end_reason END", store)
        self.assertIn('action.equals("REMOVE"),action.equals("REMOVE")?reason:null', store)
        # no other operation of the queue answers these codes
        for path, method, op in ops():
            if op["operationId"] not in ("sendToConsultationPoint", "actOnConsultationTicket", "actOnReceptionQueueTicket", "returnToConsultation"):
                for response in op["responses"].values():
                    typed = problem(response)
                    self.assertFalse(typed and {"in_consultation", "already_consulted", "command_id_reused"} & set(typed[1]), op["operationId"])


class Enumerations(unittest.TestCase):
    schemas = SPEC["components"]["schemas"]

    def test_triage_stages_are_the_case_stages(self):
        self.assertEqual(self.schemas["TriageStage"]["enum"], enum_constants(java("triage/TriageCase.java"), "Stage"))

    def test_the_triage_board_views_are_the_read_gateway_views(self):
        view = next(p for p in SPEC["paths"]["/triage/facility-queue"]["get"]["parameters"] if p["name"] == "view")
        board = java("triage/TriageFacilityQueueHttpHandler.java")
        accepted = re.search(r"VIEWS=Set\.of\(([^)]*)\)", board).group(1).replace('"', "").split(",")
        self.assertEqual(view["schema"]["enum"], accepted)
        self.assertTrue(set(accepted) <= set(enum_constants(java("triage/TriageAuthenticatedReadGateway.java"), "View")))
        self.assertTrue(view["required"])
        self.assertEqual({p["name"] for p in SPEC["paths"]["/triage/facility-queue"]["get"]["parameters"]}, {"view", "stationOrClinician", "after"})

    def test_queue_states_actions_sources_and_roles_are_those_of_the_store(self):
        migration = next((ROOT / "services/clinical-core/db/migration").glob("V421__*.sql")).read_text(encoding="utf-8")
        states = re.search(r"state IN \(([^)]*)\)", migration)
        self.assertEqual(set(self.schemas["QueueEntryState"]["enum"]), set(re.findall(r"'([A-Z_]+)'", states.group(1))))
        handler = java("triage/ConsultationHttpHandler.java")
        action = re.search(r'match\(b,"action","([A-Z_|]+)"\)', handler)
        self.assertEqual(self.schemas["QueueAction"]["enum"], action.group(1).split("|"))
        self.assertEqual(set(self.schemas["QueueAdmission"]["properties"]["source"]["enum"]), set(re.search(r'SOURCES=Set\.of\(([^)]*)\)', java("triage/ConsultationJdbc.java")).group(1).replace('"', "").split(",")))
        self.assertEqual(set(self.schemas["PointStaffRole"]["enum"]), set(re.findall(r"'([A-Z_]+)'", re.search(r"staff_role IN \(([^)]*)\)", migration).group(1))))

    def test_one_live_ticket_per_patient_is_the_rule_of_the_store(self):
        migration = next((ROOT / "services/clinical-core/db/migration").glob("V500__*.sql")).read_text(encoding="utf-8")
        self.assertIn("CREATE UNIQUE INDEX consultation_queue_one_live_per_patient ON consultation_queue_entries (tenant_id, facility_id, patient_id)\n"
                      " WHERE state IN ('WAITING','CALLED','IN_CONSULTATION');", migration)
        self.assertIn("at most one live consultation ticket (waiting, called or in consultation) in a facility", SPEC["info"]["description"])
        store = java("triage/ConsultationJdbc.java")
        self.assertIn("""private static final String LIVE="('WAITING','CALLED','IN_CONSULTATION')";""", store)
        # the receipts of ticket actions accept exactly the actions of the contract, and who started is recorded
        receipts = re.search(r"action text NOT NULL CHECK \(action IN \(([^)]*)\)\)", migration)
        self.assertEqual(re.findall(r"'([A-Z_]+)'", receipts.group(1)), self.schemas["QueueAction"]["enum"][:5])
        # V750 widened the receipt check to PAUSE, RESUME and SENT_IN, V1238 to TAKE_OVER, RETURN and SEND_TO; the current check equals the contract's actions
        widened = next((ROOT / "services/clinical-core/db/migration").glob("V1238__*.sql")).read_text(encoding="utf-8")
        current = re.search(r"CHECK \(action IN \(([^)]*)\)\)", widened)
        self.assertEqual(re.findall(r"'([A-Z_]+)'", current.group(1)), self.schemas["QueueAction"]["enum"])
        self.assertIn("ALTER TABLE consultation_queue_entries ADD COLUMN started_by uuid;", migration)
        # a move: the earlier ticket is closed with this reason and a new ticket waits, answered as not created and moved
        self.assertIn('static final String MOVED="moved to another consultation point";', store)
        self.assertIn("""SET state='REMOVED',ended_at=?,end_reason='"+MOVED+"',revision=revision+1""", store)
        self.assertIn('return new Enqueued(id,false,"WAITING",true,e.pointId());', store)
        self.assertIn("public record Enqueued(UUID entryId,boolean created,String state,boolean moved,UUID pointId){}", store)
        send = SPEC["paths"]["/triage/consultation-queue"]["post"]
        self.assertIn('"moved to another consultation point"', send["description"])
        # the wait already served counts at the new point only within one triage case
        self.assertIn("Instant waitingSince=Objects.equals(triageCase,elsewhere.triageCaseId())?elsewhere.queuedAt():now;", store)
        self.assertIn("It keeps the time the patient first queued when both tickets belong to the same triage case; otherwise its wait starts now.", send["description"])
        # a ticket in consultation is answered as it is: no refresh, no new revision
        self.assertIn('if(!elsewhere.state().equals("IN_CONSULTATION")){\n     if(seen)throw new Refused("already_consulted");', store)
        self.assertIn("a ticket in consultation is returned unchanged", send["description"])
        # the patient's own check-in never moves a ticket: the store answers the ticket the patient has, before the move
        scan = 'if(e.source().equals("SCAN"))return new Enqueued(elsewhere.entryId(),false,elsewhere.state(),false,elsewhere.pointId());'
        self.assertEqual(store.count(scan), 1)
        self.assertLess(store.index(scan), store.index("""SET state='REMOVED',ended_at=?,end_reason='"+MOVED+"',revision=revision+1"""))
        eligibility = java("triage/ConsultationEligibility.java")
        self.assertIn('if(live.isPresent()&&!live.get().pointId().equals(e.pointId()))return new ConsultationJdbc.Enqueued(live.get().entryId(),false,live.get().state(),false,live.get().pointId());', eligibility)
        self.assertIn('if(!held.point().equals(e.pointId())&&!held.source().equals("SCAN"))return new ConsultationJdbc.Enqueued(null,false,waitingNow(a,held,null),false,held.point());', eligibility)
        self.assertIn("The patient's own check-in (source SCAN) never undoes where staff sent the patient.", send["description"])
        # one held request per patient, closed in the change that replaces it, expiring after the hospital's hold period (a setting)
        self.assertIn("if(hours==null||hours.isBlank())return Duration.ofHours(24);", eligibility)
        self.assertIn('ConsultationEligibility.holdPeriod(env.get("MEDICURIA_CONSULTATION_HOLD_EXPIRY_HOURS"))', COMPOSITION)
        self.assertIn('drop(a,event.aggregateId(),patient,"hold.expired","not eligible within the hold period");', eligibility)
        self.assertIn("the hospital's hold period (24 hours unless the hospital set another; from 1 to 720 hours)", send["description"])
        for action in ("hold.recorded", "hold.queued", "hold.superseded", "hold.dropped", "hold.expired"):
            self.assertIn('"%s"' % action, store + eligibility)
        existing = self.schemas["QueueAdmissionExisting"]
        self.assertEqual((existing["if"], existing["then"]), ({"properties": {"moved": {"const": True}}, "required": ["moved"]}, {"properties": {"state": {"const": "WAITING"}}}))
        self.assertEqual((self.schemas["QueueAdmissionCreated"]["properties"]["moved"], self.schemas["QueueAdmissionHeld"]["properties"]["moved"]), ({"const": False}, {"const": False}))
        self.assertEqual(send["x-retry"]["strategy"], "idempotent-by-natural-key")

    def test_held_reasons_are_those_the_eligibility_check_answers(self):
        self.assertEqual(re.findall(r'AWAITING_[A-Z]+="(AWAITING_[A-Z]+)"', java("triage/ConsultationEligibility.java")), self.schemas["HeldReason"]["enum"])
        self.assertEqual(self.schemas["QueueAdmissionHeld"]["properties"]["state"], {"$ref": "#/components/schemas/HeldReason"})
        self.assertEqual(self.schemas["Handoff"]["properties"]["waitingReason"]["$ref"], "#/components/schemas/HeldReason")

    def test_the_nine_triage_actions_exist_and_carry_their_permission(self):
        mapping = self.schemas["TriageCommand"]["discriminator"]["mapping"]
        actions = ["FIRST_LOOK", "QUEUE_ENQUEUE", "PAYMENT_CHECK", "QUEUE_CALL", "ASSESSMENT_BEGIN", "ASSESSMENT_NARRATIVE", "OBSERVATION_RECORD", "OBSERVATION_SET", "ASSESSMENT_ATTEST"]
        self.assertEqual(list(mapping), actions)
        self.assertEqual([r["$ref"] for r in self.schemas["TriageCommand"]["oneOf"]], list(mapping.values()))
        gateway = java("triage/TriageAuthenticatedCommandGateway.java")
        permission_of = {a: permission for arm, permission in re.findall(r'case ((?:"[A-Z_]+",?)+)\s*->\s*"(triage:[a-z]+)";', gateway) for a in re.findall(r'"([A-Z_]+)"', arm)}
        by_action = SPEC["paths"]["/triage/patients/{patientId}/cases/{caseId}/commands"]["post"]["x-required-capabilities"]["byAction"]
        self.assertEqual(list(by_action), actions)
        for action, ref in mapping.items():
            with self.subTest(action=action):
                schema = deref({"$ref": ref})
                self.assertEqual(schema["properties"]["action"], {"const": action})
                self.assertTrue({"commandId", "expectedRevision", "action"} <= set(schema["required"]))
                self.assertEqual(by_action[action], [permission_of[action]])
        strict = java("triage/TriageStrictJson.java")
        allowed = set(re.search(r"FIELDS=Set\.of\(([^)]*)\)", strict).group(1).replace('"', "").split(","))
        for ref in mapping.values():
            self.assertTrue(set(deref({"$ref": ref})["properties"]) <= allowed, ref)
        observation = set(re.search(r'Set<String> fields=Set\.of\(([^)]*)\)', strict).group(1).replace('"', "").split(","))
        self.assertEqual(set(self.schemas["TriageObservationInput"]["properties"]), observation - {"replaces"})
        self.assertEqual(set(self.schemas["TriageObservationInput"]["required"]), observation - {"replaces"})

    def test_sign_and_send_is_what_the_gateway_does(self):
        gateway, handler, eligibility = java("triage/TriageAuthenticatedCommandGateway.java"), java("triage/TriageCommandHttpHandler.java"), java("triage/ConsultationEligibility.java")
        op = SPEC["paths"]["/triage/patients/{patientId}/cases/{caseId}/commands"]["post"]
        attest = self.schemas["TriageAssessmentAttest"]
        # the consultation point is optional on a signature; a text or a measurement is refused
        self.assertEqual(sorted(attest["required"]), ["action", "commandId", "expectedRevision"])
        self.assertIn("reference", attest["properties"])
        self.assertIn('if(input.action().equals("ASSESSMENT_ATTEST")){\n   if(input.observation()!=null||input.observations()!=null||input.text()!=null)throw new IllegalArgumentException("triage command argument shape invalid");\n   return;\n  }', gateway)
        self.assertIn('UUID reference=data.containsKey("reference")?uuid(data.get("reference")):null;', handler)
        # with a point, the caller must also be allowed to send a patient; the refusal is the 404 that discloses nothing
        self.assertEqual(op["x-required-capabilities"]["conditional"], [{"when": "ASSESSMENT_ATTEST names a consultation point in reference", "anyOf": ["triage:queue", "triage:handover"]}])
        self.assertIn('if(!actor.capabilities().contains("triage:queue")&&!actor.capabilities().contains("triage:handover"))throw new SecurityException("clinical resource unavailable");', gateway)
        # an unknown or closed point refuses the signature with 422. The refusal is worked out before the case is locked and thrown inside
        # the signing transaction, after the case was found, a repeat answered and the revision compared, and before the signature is applied.
        self.assertIn('if(stores.apply(a).point(pointId).filter(ConsultationJdbc.Point::active).isEmpty())return new IllegalArgumentException("consultation point unknown or closed");', eligibility)
        refusal = "final RuntimeException refused=to.refusal(actor,input.reference());"
        self.assertEqual(gateway.count(refusal), 1)
        self.assertLess(gateway.index('throw new SecurityException("clinical resource unavailable");'), gateway.index(refusal))
        self.assertIn("attest=c->{if(refused!=null)throw refused;return sign.apply(c);};", gateway)
        self.assertIn('}catch(IllegalArgumentException ex){reply(x,422,"invalid_request",requestId);}', handler)
        # The contract states that the request to send is recorded together with the signature, both or neither. It is written on the
        # signature's own database transaction, after the case, its audit event and its receipt, and only for a command that is carried
        # out: a refused or repeated signature never reaches it. If this changes, that paragraph of the description must change with it.
        join = "send=(transaction,after)->to.record(transaction,actor,after,input.reference(),command.trustedNow());"
        sign = "var result=coordinator.mutate(actor,proof,scope,command,cap,input.action(),input.canonical(),c->signed[0]=checked.apply(c),send);"
        self.assertEqual((gateway.count(join), gateway.count(sign)), (1, 1))
        coordinator = java("triage/TriageCommandCoordinator.java")
        receipt = "tx.saveReceipt(scope,new TriagePersistencePort.Receipt(command.commandId(),expectedFingerprint,after.revision(),last.digest(),command.trustedNow()));\n   if(joined!=null)try{joined.with(transaction,after);}"
        self.assertEqual(coordinator.count(receipt), 1)
        self.assertIn("return joined==null?database.transaction(tx->work.apply(null,tx)):database.transactionWithConnection(work);", coordinator)
        self.assertIn("ScopedDbTransaction.bind(signature,a);\n  ConsultationJdbc.lockPatient(signature,a,signed.patient());", eligibility)
        self.assertIn('writeHold(signature,a,signed.patient(),pointId,"TRIAGE",signed.id(),null,AWAITING_PAYMENT,now);', eligibility)
        # a patient who is with a doctor, or whose case was already seen, is not sent, and the signature is not refused for it
        self.assertIn("WHERE patient_id=? AND (state='IN_CONSULTATION' AND started_at>=? OR state='COMPLETED' AND triage_case_id=?) LIMIT 1\",r->1,signed.patient(),ConsultationJdbc.openSince(signature,now),signed.id()).isPresent())return;", eligibility)
        # queueing a patient who is already eligible happens after the commit, never for a repeat
        self.assertIn("if(signed[0]!=null&&follow!=null)try{follow.signed(actor,signed[0],command.trustedNow());}", gateway)
        self.assertIn("The request to send is recorded together with the signature, as one change: both are recorded, or neither.", op["description"])
        self.assertIn("a repeated signing request records nothing a second time and moves nobody", op["description"])
        self.assertIn(".sendingSignedTo(eligibility)\n", COMPOSITION)
        # no status or code was added to the operation for it
        self.assertEqual(set(op["responses"]), {"200", "400", "401", "404", "406", "409", "412", "413", "415", "422", "503"})

    def test_the_handoff_answer_is_what_the_handler_writes(self):
        handler, eligibility = java("triage/TriageCommandHttpHandler.java"), java("triage/ConsultationEligibility.java")
        handoff = self.schemas["Handoff"]
        self.assertEqual(handoff["properties"]["outcome"]["enum"], ["QUEUED", "HELD", "CONSULTED", "NONE"])
        self.assertIn('if(h==null||!Set.of("QUEUED","HELD","CONSULTED","NONE").contains(h.outcome()))return "";', handler)
        self.assertIn('if(h==null||!Set.of("QUEUED","HELD","CONSULTED","NONE").contains(h.outcome()))throw new IllegalStateException("handoff unavailable");', java("triage/TriageReadHttpHandler.java"))
        self.assertEqual(set(handoff["properties"]), {"outcome", "pointId", "waitingReason"})
        self.assertEqual(sorted(handoff["required"]), ["outcome", "pointId"])
        self.assertIn(r'''return ",\"handoff\":{\"outcome\":\""+h.outcome()+"\",\"pointId\":"+(h.pointId()==null?"null":"\""+h.pointId()+"\"")''', handler)
        self.assertIn(r'''+("HELD".equals(h.outcome())&&h.waitingReason()!=null&&h.waitingReason().matches("[A-Z_]{2,40}")?",\"waitingReason\":\""+h.waitingReason()+"\"":"")+"}";''', handler)
        # only on a signature, and it can be absent, so the receipt does not require it
        self.assertIn('+(input.action().equals("ASSESSMENT_ATTEST")?handoff(actor.get(),r.patient(),r.caseId()):"")+"}",requestId);', handler)
        self.assertIn('}catch(RuntimeException e){System.err.println("triage handoff not reported: "+e.getClass().getSimpleName());return "";}', handler)
        self.assertEqual(sorted(self.schemas["CommandReceipt"]["required"]), ["eventDigest", "replay", "revision"])
        self.assertIn(".reportingHandoff((a,patient,caseId)->{var h=eligibility.handoff(a,patient,caseId);return new TriageCommandHttpHandler.Handoff(h.outcome(),h.pointId(),h.waitingReason());});", COMPOSITION)
        # the three outcomes as the eligibility check produces them: a live ticket wherever it is, else the request held for this case, else
        # none. It reads only: the same method answers a signature, its repeat and the read of the handoff.
        queued = 'if(live.isPresent())return new Handoff("QUEUED",live.get().pointId(),live.get().entryId(),null,live.get().state());'
        held = 'return new Handoff("HELD",held.point(),null,waitingNow(a,held,caseId),null);'
        self.assertEqual((eligibility.count(queued), eligibility.count(held)), (1, 1))
        self.assertLess(eligibility.index(queued), eligibility.index(held))
        # a consultation a doctor finished for this very case is not "sent nowhere": it is told apart, after a live ticket and before a held request
        consulted = 'if(seen.isPresent())return new Handoff("CONSULTED",seen.get().pointId(),seen.get().entryId(),null,null);'
        self.assertEqual(eligibility.count(consulted), 1)
        self.assertLess(eligibility.index(queued), eligibility.index(consulted))
        self.assertLess(eligibility.index(consulted), eligibility.index(held))
        self.assertIn("a finished consultation of this case", handoff["description"])
        self.assertIn('static final Handoff NONE=new Handoff("NONE",null,null,null,null);', eligibility)
        self.assertNotIn("handoffAfterSign", eligibility + COMPOSITION)
        self.assertIn("which is not always the point asked for", handoff["description"])

    def test_the_handoff_can_be_read_again_and_reading_changes_nothing(self):
        read, eligibility = java("triage/TriageReadHttpHandler.java"), java("triage/ConsultationEligibility.java")
        op = SPEC["paths"]["/triage/patients/{patientId}/cases/{caseId}/handoff"]["get"]
        state = self.schemas["TriageHandoffState"]
        self.assertEqual((set(state["properties"]), set(state["required"])), ({"handoff", "ticketState"}, {"handoff", "ticketState"}))
        self.assertEqual(state["properties"]["handoff"], {"$ref": "#/components/schemas/Handoff"})
        self.assertEqual(state["properties"]["ticketState"]["enum"], ["WAITING", "CALLED", "IN_CONSULTATION", None])
        self.assertEqual(op["responses"]["200"]["content"]["application/json"]["schema"], {"$ref": "#/components/schemas/TriageHandoffState"})
        # the rule of the answer to a signature, not a second version of it
        self.assertIn(".reportingHandoff((a,patient,caseId)->{var h=eligibility.handoff(a,patient,caseId);return new TriageReadHttpHandler.Handoff(h.outcome(),h.pointId(),h.waitingReason(),h.ticketState());});", COMPOSITION)
        # the case is read first, under the rule of the case summary, so a case the caller may not read is 404 before the queue is looked at
        self.assertIn("reader.read(actor.get(),proof.get(),r.patient(),List.of(r.caseId()),TriageAuthenticatedReadGateway.View.CASE_SUMMARY,now,null,null);\n"
                      "        ClinicalResponse.send(x,200,handoff(source.of(actor.get(),r.patient(),r.caseId())),requestId);", read)
        self.assertIn(r'''return "{\"handoff\":{\"outcome\":\""+h.outcome()+"\",\"pointId\":"+safeId(h.pointId())''', read)
        self.assertIn(r'''+",\"ticketState\":"+(queued?"\""+h.ticketState()+"\"":"null")+"}";''', read)
        # nothing in the method that answers it writes: it has no statement that inserts, updates or queues
        body = eligibility[eligibility.index("public Handoff handoff(TrustedAccessContext a,UUID patient,UUID caseId){"):eligibility.index("private void hold(")]
        for writing in ("INSERT", "UPDATE", "enqueue(", "closeHold(", "writeHold(", "drop(", "recheck("):
            self.assertNotIn(writing, body)
        self.assertIn("The read changes nothing", op["description"])

    def test_what_was_recorded_on_a_case_is_read_with_the_builder_of_the_doctor_s_read(self):
        read, gateway, view, consultation = (java("triage/TriageReadHttpHandler.java"), java("triage/TriageAuthenticatedReadGateway.java"),
                                             java("triage/TriageRecordView.java"), java("triage/ConsultationHttpHandler.java"))
        # both reads of a case need the permission of the existing case reads, and current access to the patient: no new permission name
        for part in ("handoff", "assessment"):
            op = SPEC["paths"]["/triage/patients/{patientId}/cases/{caseId}/" + part]["get"]
            self.assertEqual(op["x-required-capabilities"]["allOf"], ["triage:read"])
            self.assertEqual(set(op["x-required-capabilities"]), {"allOf", "patientAccess"})
            self.assertEqual(set(op["responses"]), {"200", "400", "401", "404", "406", "503"})
            self.assertEqual(op["tags"], ["Triage"])
        self.assertIn('var proof=evidence.resolve(actor.get(),r.patient(),"triage:read",now);\n      if(proof==null||proof.isEmpty()){reply(x,404,"not_found",requestId);return;}', read)
        self.assertIn('TriageAuthorization.require(identity,proof,identity.tenantId(),identity.facilityId(),patient,"triage:read",trustedNow);\n  return port.reading(tx->{\n'
                      "   var c=tx.loadShared(new TriagePersistencePort.Scope(identity.tenantId(),identity.facilityId(),patient,caseId));\n"
                      '   if(c==null)throw new SecurityException("triage resource unavailable");', gateway)
        self.assertIn('"/api/v1/triage/patients/([0-9a-f-]{36})/cases/([0-9a-f-]{36})(/history|/handoff|/assessment)?"', read)
        # one builder for the doctor's read by ticket and the nurse's read by case, so the two answers cannot drift
        self.assertIn("send(x,200,TriageRecordView.forTicket(c,e.patient(),e.encounterId()),rid);", consultation)
        self.assertIn("ClinicalResponse.send(x,200,ConsultationHttpHandler.json(TriageRecordView.forCase(reader.readCase(actor.get(),proof.get(),r.patient(),r.caseId(),now))),requestId);", read)
        doctor, nurse = self.schemas["TriageRecordForDoctor"], self.schemas["TriageAssessmentRecord"]

        def written(method):
            body = view[view.index("static Map<String,Object> " + method + "("):].split("\n }\n")[0]
            return set(re.findall(r'"([A-Za-z]+)"', body))
        measurement = written("measurement")
        self.assertEqual(measurement, set(doctor["properties"]["observations"]["items"]["properties"]))
        self.assertEqual(written("forTicket") - {"assessmentNarrative"}, set(doctor["properties"]))
        self.assertEqual(set(doctor["required"]), set(doctor["properties"]))
        self.assertEqual(written("forCase") - {"assessmentNarrative", "code", "reason", "id", "recordedBy", "replaces", "replacedBy"}, set(nurse["properties"]))
        self.assertEqual(set(nurse["required"]), set(nurse["properties"]))
        entry = nurse["properties"]["observations"]["items"]
        self.assertEqual(set(entry["properties"]), measurement | {"id", "recordedBy", "replaces", "replacedBy"})
        self.assertEqual(set(entry["required"]), set(entry["properties"]))
        self.assertEqual(set(nurse["properties"]["declinedMeasurements"]["items"]["properties"]), {"code", "reason"})
        for member in ("id", "recordedBy", "replaces", "replacedBy", "declinedMeasurements", "stage", "revision"):
            self.assertIn('"%s"' % member, view)
        # the doctor sees the latest version of each measurement; the nurse's read lists every version with its links
        self.assertIn("ordered(c).stream().filter(o->!corrected.containsKey(o.id())).map(TriageRecordView::measurement).toList()", view)
        self.assertIn('row.put("recordedBy",o.recordedBy());row.put("replaces",o.replaces());row.put("replacedBy",corrected.get(o.id()));', view)
        # the time a value was saved is only in the change history, and no name is made up for the staff identifier
        self.assertNotIn("savedAt", json.dumps(nurse))
        description = SPEC["paths"]["/triage/patients/{patientId}/cases/{caseId}/assessment"]["get"]["description"]
        self.assertIn("This contract has no operation that turns a staff identifier into a name", description)
        self.assertIn("The time a value was saved is not part of this answer", description)

    def test_the_four_note_operations_exist_with_their_inputs(self):
        mapping = self.schemas["NoteCommand"]["discriminator"]["mapping"]
        self.assertEqual(list(mapping), ["note.create_draft", "note.title_draft", "note.set_section", "note.mark_confidential"])
        notes = java("longitudinal/NoteActions.java")
        screen = (ROOT / "apps/web/lib/consultation/visit-note.mjs").read_text(encoding="utf-8")
        inputs = {"note.create_draft": {"noteId"}, "note.title_draft": {"noteId", "title"}, "note.set_section": {"noteId", "section", "text"}, "note.mark_confidential": {"noteId", "confidential"}}
        for operation, ref in mapping.items():
            with self.subTest(operation=operation):
                schema = deref({"$ref": ref})
                self.assertEqual(schema["properties"]["operation"], {"const": operation})
                self.assertEqual(sorted(schema["required"]), ["commandId", "expectedRevision", "inputs", "operation"])
                self.assertEqual(set(schema["properties"]["inputs"]["properties"]), inputs[operation])
                self.assertEqual(set(schema["properties"]["inputs"]["required"]), inputs[operation])
                self.assertIn('"%s"' % operation, notes)
                self.assertIn(operation, screen)
        core = java("longitudinal/ClinicalCaseCore.java")
        self.assertIn("public enum Status { %s }" % ", ".join(self.schemas["NoteStatus"]["enum"]), core)
        self.assertIn("public enum Stage { %s }" % ", ".join(self.schemas["EncounterStage"]["enum"]), core)

    def test_request_members_of_the_queue_are_the_handler_s_field_lists(self):
        handler = java("triage/ConsultationHttpHandler.java")
        add = re.search(r'fields\(b,Set\.of\("patientId","source"\),([^)]*)\)', handler)
        self.assertIsNotNone(add)
        admission = self.schemas["QueueAdmission"]
        self.assertEqual(set(admission["properties"]), {"patientId", "source"} | set(add.group(1).replace('"', "").split(",")))
        self.assertEqual(sorted(admission["required"]), ["patientId", "source"])
        act = re.search(r'fields\(b,Set\.of\("action","expectedRevision"\),([^)]*)\)', handler)
        self.assertIsNotNone(act)
        request = self.schemas["QueueActionRequest"]
        self.assertEqual(set(request["properties"]), {"action", "expectedRevision"} | set(act.group(1).replace('"', "").split(",")))
        self.assertEqual(set(request["properties"]), {"action", "expectedRevision", "reason", "commandId", "pointId", "seenCriticalResults"})
        # the confirmed critical results are optional and go with a finish only
        self.assertIn('if(!seen.isEmpty()&&!action.equals("COMPLETE"))throw new IllegalArgumentException("seenCriticalResults");', handler)
        self.assertIn('ids(b,"seenCriticalResults",%d)' % request["properties"]["seenCriticalResults"]["maxItems"], handler)
        self.assertEqual(sorted(request["required"]), ["action", "expectedRevision"])
        # the command identifier is optional, and null counts as absent
        self.assertIn('UUID command=b.get("commandId")==null?null:id(b,"commandId");', handler)
        self.assertEqual(request["properties"]["commandId"]["oneOf"], [{"$ref": "#/components/schemas/Uuid"}, {"type": "null"}])

    def test_a_consent_check_without_an_answer_is_counted_and_never_named(self):
        """A patient nobody could check stays out of the list, and the list says how many there are."""
        queue = java("triage/TriageFacilityQueueHttpHandler.java")
        page = self.schemas["TriageQueuePage"]
        self.assertEqual(set(page["properties"]), {"items", "truncated", "consentUnanswered"})
        self.assertNotIn("consentUnanswered", page["required"], "absent when every check was answered")
        self.assertIn('(found.unanswered()==0?"":",\\"consentUnanswered\\":"+found.unanswered())', queue)
        self.assertIn("if(asked.unanswered())unanswered.incrementAndGet();\n      if(!asked.granted())return null;", queue)
        source = java("production/ConsentBackedEvidenceSource.java")
        self.assertIn("catch(RuntimeException e){return ClinicalEvidenceAnswer.UNANSWERED;}", source)
        # no answer is never proof
        self.assertIn('if(unanswered&&proof.isPresent())throw', java("security/ClinicalEvidenceAnswer.java"))

    def test_answer_members_are_those_the_handlers_write(self):
        handler = java("triage/ConsultationHttpHandler.java")
        cases = {
            "QueueAdmissionCreated": 'map("entryId",r.entryId(),"created",r.created(),"state",r.state(),"moved",r.moved(),"pointId",r.pointId())',
            "QueueActionResult": 'map("entryId",entryId,"state",done.state(),"revision",done.revision(),"encounterId",done.encounterId(),"replay",done.replay())',
            "ConsultationQueuePage": 'map("entries",rows(a,db,visible.stream().limit(100).toList(),label,now),"assignedPoints",assigned.size(),"hidden",hidden,"consentUnanswered",access.unanswered(),"truncated",truncated,"standardPriorities",policy!=null&&policy.standard())',
        }
        for schema, written in cases.items():
            with self.subTest(schema=schema):
                self.assertIn(written, handler)
                members = set(re.findall(r'"([A-Za-z]+)",', written))
                self.assertEqual(set(self.schemas[schema]["properties"]), members)
                # the handler writes every member on every answer, so every member is required
                self.assertEqual(set(self.schemas[schema]["required"]), members)
        for schema in ("QueueAdmissionExisting", "QueueAdmissionHeld"):
            self.assertEqual(set(self.schemas[schema]["properties"]), {"entryId", "created", "state", "moved", "pointId"})
            self.assertEqual(set(self.schemas[schema]["required"]), {"entryId", "created", "state", "moved", "pointId"})
        self.assertIn("r.entryId()==null?202:r.created()?201:200", handler)
        # the caller's own consultations: the whole query string, the same page members, at most 100, and truncated says when there were more
        self.assertIn('if("scope=mine-in-consultation".equals(query)){ownConsultations(x,a,db,now,rid);return;}', handler)
        self.assertIn('if(query!=null){if(!query.matches("pointId="+U)){refuse(x,400,"invalid_request",rid);return;}only=UUID.fromString(query.substring(8));}', handler)
        own = 'send(x,200,map("entries",rows(a,db,visible,label,now),"assignedPoints",assigned,"hidden",(long)(started.size()-visible.size()),"consentUnanswered",access.unanswered(),"truncated",truncated,"standardPriorities",policy!=null&&policy.standard()),rid);'
        self.assertIn(own, handler)
        self.assertEqual(set(re.findall(r'"([A-Za-z]+)",', own)), set(self.schemas["ConsultationQueuePage"]["properties"]))
        self.assertIn('need(a,"triage:read");\n  var found=db.inConsultationBy(a.actorId());', handler)
        # one more than is shown is read, so that the answer can say there were more
        self.assertIn("boolean truncated=found.size()>ConsultationJdbc.OWN_CONSULTATIONS;\n  // The newest are kept; they are shown with the earliest started first.\n  var started=(truncated?found.subList(0,ConsultationJdbc.OWN_CONSULTATIONS):found).reversed();", handler)
        self.assertIn("public static final int OWN_CONSULTATIONS=100;", java("triage/ConsultationJdbc.java"))
        self.assertIn("WHERE e.state='IN_CONSULTATION' AND e.started_by=? ORDER BY e.started_at DESC,e.entry_id DESC LIMIT \"+(OWN_CONSULTATIONS+1)", java("triage/ConsultationJdbc.java"))
        listing = SPEC["paths"]["/triage/consultation-queue"]["get"]
        self.assertIn("at most 100 tickets, the earliest started first, and it is the oldest that are left out; `truncated` says when the caller started more than 100", listing["description"])
        self.assertEqual([(p["name"], p["required"]) for p in listing["parameters"]], [("pointId", False), ("scope", False)])
        self.assertEqual(listing["parameters"][1]["schema"]["enum"], ["mine-in-consultation"])
        row = self.schemas["ConsultationQueueEntry"]
        for member in row["properties"]:
            self.assertIn('"%s"' % member, handler, "the queue row member %s is not written by the handler" % member)
        # the members written for every row are required; age and sex are added only when the patient registry answers
        written = re.search(r"var rows=shown\.stream\(\)\.map\(e->map\((.*?)\)\)\.toList\(\);", handler, re.S).group(1)
        always = set(re.findall(r'"([A-Za-z]+)",', written))
        self.assertIn("startedBy", always)
        self.assertEqual(set(row["required"]) - always, {"waitedMinutes"})
        self.assertEqual(always - set(row["required"]), set())
        # the age in months is there only for a child under two years with a known birth date, so it is never required
        self.assertEqual(set(row["properties"]) - set(row["required"]), {"ageYears", "ageMonths", "ageEstimated", "administrativeSex"})
        self.assertIn('if(b.ageMonths()!=null)r.put("ageMonths",b.ageMonths());', handler)
        for member in self.schemas["TriageRecordForDoctor"]["properties"]:
            self.assertIn('"%s"' % member, java("triage/TriageRecordView.java"))
        summary = java("longitudinal/LongitudinalHttpHandler.java")
        for schema in ("EncounterSummary", "NoteIndexEntry", "NoteIndexPage", "Note", "EncounterCommandReceipt"):
            for member in self.schemas[schema]["properties"]:
                self.assertIn('\\"%s\\"' % member, summary, "%s.%s" % (schema, member))
        self.assertEqual(set(self.schemas["CommandReceipt"]["properties"]), {"revision", "eventDigest", "replay", "handoff"})
        for member in self.schemas["CommandReceipt"]["properties"]:
            self.assertIn('\\"%s\\"' % member, java("triage/TriageCommandHttpHandler.java"))
        self.assertIn('{\\"provisioned\\":true}', java("longitudinal/EncounterProvisioningHttpHandler.java"))
        board = java("triage/TriageFacilityQueueHttpHandler.java")
        for member in self.schemas["TriageQueueItem"]["properties"]:
            self.assertIn(member, board, member)
        patient = java("triage/ConsultationPatientSummaryHttpHandler.java")
        for member in ("patientId", "entryId", "encounterId", "pointNameEn", "pointNameFr", "demographics", "occupations", "addresses", "contacts", "identifiers", "aliases"):
            self.assertIn('"%s"' % member, patient)
        self.assertEqual(set(self.schemas["PatientForDoctor"]["properties"]["attributesStatus"]["enum"]), {"available", "not_configured", "outside_care_scope", "unavailable"})
        for value in self.schemas["PatientForDoctor"]["properties"]["attributesStatus"]["enum"]:
            self.assertIn('"%s"' % value, patient)


class Permissions(unittest.TestCase):
    def names(self, node):
        if isinstance(node, dict):
            for key, value in node.items():
                if key in ("allOf", "anyOf") and isinstance(value, list) and all(isinstance(v, str) for v in value):
                    yield from value
                elif key == "byAction":
                    for values in value.values():
                        yield from values
                else:
                    yield from self.names(value)
        elif isinstance(node, list):
            for value in node:
                yield from self.names(value)

    def test_every_named_permission_is_checked_somewhere_in_its_handler_group(self):
        sources = {
            "intake": ["triage"], "commands": ["triage"], "triage-read": ["triage"], "facility-queue": ["triage"], "consultation": ["triage"], "consultation-patients": ["triage"], "reception-queue": ["triage"],
            "provisioning": ["longitudinal"], "encounter": ["longitudinal"],
        }
        text = {folder: "".join(p.read_text(encoding="utf-8") for p in sorted((JAVA / folder).glob("*.java"))) for folder in ("triage", "longitudinal")}
        for name, entry in HANDLERS.items():
            for path in entry["paths"]:
                for method in METHODS:
                    op = SPEC["paths"][path].get(method)
                    if not op:
                        continue
                    for permission in set(self.names(op["x-required-capabilities"])):
                        with self.subTest(op=op["operationId"], permission=permission):
                            self.assertRegex(permission, r"^[a-z]+(?:[:.][a-z]+)+$")
                            self.assertTrue(any('"%s"' % permission in text[folder] for folder in sources[name]), "no source checks %s" % permission)

    def test_start_and_complete_belong_to_the_receiving_clinician_assigned_to_the_point(self):
        op = SPEC["paths"]["/triage/consultation-queue/{entryId}"]["post"]
        act = op["x-required-capabilities"]
        self.assertEqual(act["conditional"], [
            {"when": "action is START, COMPLETE, PAUSE, RESUME or SEND_TO", "allOf": ["triage:receive"], "assignedToPoint": "always, except for the clinician who started the consultation"},
            {"when": "action is TAKE_OVER", "allOf": ["triage:receive"], "assignedToPoint": "never"},
            {"when": "action is CALL, NO_ANSWER, REMOVE, SENT_IN or RETURN", "anyOf": ["triage:queue", "triage:receive"], "assignedToPoint": "only when the caller does not hold triage:queue"},
        ])
        self.assertFalse({"planned", "allOf", "anyOf", "byAction"} & set(act), "the rule depends on the action, so it is stated per action only")
        handler = java("triage/ConsultationHttpHandler.java")
        self.assertIn('boolean clinicians=action.equals("START")||action.equals("COMPLETE")||action.equals("PAUSE")||action.equals("RESUME")||action.equals("SEND_TO")||action.equals("TAKE_OVER");', handler)
        self.assertIn('if(clinicians)need(a,"triage:receive");else need(a,"triage:queue","triage:receive");', handler)
        self.assertIn('if(!own&&!action.equals("TAKE_OVER")&&(clinicians||!any(a,"triage:queue"))&&db.point(current.pointId()).filter(p->mine(a,p)).isEmpty())throw new ConsultationJdbc.Refused("permission_denied");', handler)
        self.assertIn('private static void need(TrustedAccessContext a,String... caps){if(!any(a,caps))throw new ConsultationJdbc.Refused("permission_denied");}', handler)
        self.assertIn("permission_denied", problem(op["responses"]["403"])[1])
        # a patient outside the caller's care is answered 404 before the assignment is looked at
        self.assertIn('if(!covered(a,current.patient(),"triage:read",now))throw new ConsultationJdbc.Refused("not_found");', handler)

    def test_start_opens_the_visit_with_the_caller_s_own_permissions(self):
        handler, opener, store = java("triage/ConsultationHttpHandler.java"), java("longitudinal/ConsultationVisitOpener.java"), java("triage/ConsultationJdbc.java")
        op = SPEC["paths"]["/triage/consultation-queue/{entryId}"]["post"]
        # only for a START that can succeed, and before the ticket changes
        opened = 'if(action.equals("START")&&open!=null&&current.revision()==expected&&(current.state().equals("WAITING")||current.state().equals("CALLED")))visit=open.open(a,current,db.finishedVisits(current),now);'
        changed = "var done=db.act(a,entryId,action,expected,reason,command,visit,target,seen,now);"
        self.assertEqual((handler.count(opened), handler.count(changed)), (1, 1))
        self.assertLess(handler.index(opened), handler.index(changed))
        self.assertIn("return consultationVisits.open(a,ticket.entryId(),ticket.patient(),ticket.encounterId(),finished,at);}", COMPOSITION)
        # each step uses the caller's own permission; without it there is no visit and the consultation still starts
        for permission in ("encounter.read", "encounter.provision", "encounter.write"):
            self.assertIn('evidence.resolve(actor,patient,"%s",now)' % permission, opener)
            self.assertIn(permission, op["x-required-capabilities"]["description"])
        self.assertIn("}catch(SecurityException denied){return null;}", opener)
        # nor does any other failure to open or find a visit stop the consultation: it ends without a visit, and only the kind of failure is logged
        self.assertIn('catch(RuntimeException failed){\n   // The ticket still starts, without a visit. Only the kind of failure is logged: no patient, ticket or visit identifier.\n'
                      '   System.err.println("consultation visit not opened: "+failed.getClass().getSimpleName());\n   return null;\n  }', opener)
        self.assertIn("final Instant now=at.truncatedTo(java.time.temporal.ChronoUnit.MICROS);", opener)
        # a stay in hospital is not continued as a consultation visit, unless the ticket itself names it
        self.assertIn("if(outpatientOnly&&s.admissionApproved())return null;", opener)
        self.assertIn("activate(actor,patient,candidate,read.get(),now,!candidate.equals(ticketVisit));", opener)
        # the visit reused: planned or in progress, used within the reuse period, a hospital setting with a default of 24 hours
        self.assertIn("if(hours==null||hours.isBlank())return Duration.ofHours(24);", opener)
        self.assertIn("WHERE patient_id=? AND stage IN ('PLANNED','ACTIVE') AND updated_at>=? ", opener)
        self.assertIn("24 hours unless the hospital set another", op["description"])
        # the ticket keeps the visit and who started; the answer always carries the ticket's visit (or null) and replay
        self.assertIn('+"started_by=CASE WHEN ? THEN ?::uuid ELSE started_by END,encounter_id=COALESCE(?::uuid,encounter_id),"', store)
        self.assertIn("return new Acted(entryId,after.state(),after.revision(),after.encounterId(),false);", store)
        result = SPEC["components"]["schemas"]["QueueActionResult"]
        self.assertEqual(result["properties"]["encounterId"]["oneOf"], [{"$ref": "#/components/schemas/Uuid"}, {"type": "null"}])
        self.assertEqual(result["properties"]["replay"]["type"], "boolean")

    def test_each_write_states_the_retry_rule_its_code_supports(self):
        strategy = {op["operationId"]: op["x-retry"]["strategy"] for _, _, op in ops()}
        self.assertEqual({k: v for k, v in strategy.items() if v != "safe"}, {
            "recordTriageArrival": "replay-by-command-id",
            "sendTriageCommand": "replay-by-command-id",
            "sendToConsultationPoint": "idempotent-by-natural-key",
            "actOnConsultationTicket": "replay-by-command-id",
            "returnToConsultation": "idempotent-by-natural-key",
            "actOnReceptionQueueTicket": "replay-by-command-id",
            "provisionEncounter": "re-read-then-retry",
            "sendEncounterNoteCommand": "replay-by-command-id",
        })
        # a ticket action is safe to repeat only when it carried a command identifier: the rule says what to do without one
        self.assertIn("if it did not, read the queue again", SPEC["paths"]["/triage/consultation-queue/{entryId}"]["post"]["x-retry"]["afterLostReply"])


# ---- 3. what is planned is exactly the pinned list (empty since 1.1.0)

class Planned(unittest.TestCase):
    def test_the_planned_elements_are_exactly_the_pinned_list(self):
        self.assertEqual(set(planned_pointers(SPEC)), PLANNED_POINTERS)
        self.assertEqual(SPEC["x-status-values"].keys(), {PLANNED})

    def test_x_status_has_no_other_value(self):
        def values(node):
            if isinstance(node, dict):
                if "x-status" in node:
                    yield node["x-status"]
                for value in node.values():
                    yield from values(value)
            elif isinstance(node, list):
                for value in node:
                    yield from values(value)
        self.assertEqual(set(values(SPEC)), {PLANNED} if PLANNED_POINTERS else set())

    def test_nothing_required_is_planned(self):
        # a planned member is optional, so that a service without it and a service with it both conform
        def walk(node, pointer):
            if isinstance(node, dict):
                for name in node.get("required", []) if isinstance(node.get("required"), list) else []:
                    member = (node.get("properties") or {}).get(name)
                    if isinstance(member, dict):
                        self.assertNotEqual(member.get("x-status"), PLANNED, pointer + "/" + name)
                for key, value in node.items():
                    walk(value, pointer + "/" + key)
            elif isinstance(node, list):
                for index, value in enumerate(node):
                    walk(value, pointer + "/" + str(index))
        walk(SPEC, "")

    def test_with_nothing_planned_the_contract_of_today_is_the_whole_contract(self):
        if not PLANNED_POINTERS:
            self.assertEqual(TODAY, SPEC)
            self.assertNotIn("x-planned-values", json.dumps(SPEC))
            for _, _, op in ops():
                for key in ("x-retry", "x-required-capabilities"):
                    self.assertNotIn("planned", op[key], op["operationId"])
        # the helper still removes a planned member, a planned list item and a planned enum value, for the day one is added again
        sample_contract = {"properties": {"old": {"type": "string"}, "new": {"x-status": PLANNED, "type": "string"}},
                           "parameters": [{"name": "a"}, {"x-status": PLANNED, "name": "b"}],
                           "code": {"enum": ["kept", "later"], "x-planned-values": {"x-status": PLANNED, "values": ["later"]}}}
        self.assertEqual(strip_planned(sample_contract), {"properties": {"old": {"type": "string"}}, "parameters": [{"name": "a"}], "code": {"enum": ["kept"]}})
        self.assertEqual(sorted(planned_pointers(sample_contract)), ["/code/x-planned-values", "/parameters/1", "/properties/new"])



# ---- 4. the front desk's queue (1.4.0): no clinical member, the same queue store

class ReceptionQueue(unittest.TestCase):
    handler = java("triage/ReceptionQueueHttpHandler.java")
    schemas = SPEC["components"]["schemas"]
    CLINICAL = {"reasonForVisit", "priorityCode", "priorityRank", "priorityLabelEn", "priorityLabelFr", "emergency", "triageCaseId", "encounterId", "triagedAt", "observations", "vitals"}

    def test_rows_carry_no_clinical_member_and_are_what_the_handler_writes(self):
        row = self.schemas["ReceptionQueueEntry"]
        self.assertEqual(set(row["properties"]) & self.CLINICAL, set())
        written = re.search(r"rows\.add\(map\((.*?)\)\);", self.handler, re.S).group(1)
        self.assertEqual(set(re.findall(r'"([A-Za-z]+)",', written)), set(row["properties"]))
        self.assertEqual(set(row["required"]), set(row["properties"]))
        for member in self.CLINICAL:
            self.assertNotIn('"%s"' % member, self.handler, member)
        self.assertEqual(set(self.schemas["ReceptionQueueActionResult"]["properties"]), {"entryId", "state", "revision", "replay"})

    def test_the_desk_acts_through_the_one_queue_store_with_its_own_permission(self):
        self.assertIn("if(!any(a,ARRIVAL,MANAGE))throw new ConsultationJdbc.Refused(\"permission_denied\");", self.handler)
        self.assertIn("var done=db.act(a,entryId,action,expected,reason,command,null,now);", self.handler)
        self.assertLess(self.handler.index("var repeat=db.replayed(a,entryId,action,expected,reason,command);"), self.handler.index("var current=db.find(entryId);"))
        for capability in ('"triage:read"', '"triage:queue"', '"triage:receive"'):
            self.assertNotIn(capability, self.handler)
        request = self.schemas["ReceptionQueueActionRequest"]
        self.assertEqual(request["properties"]["action"]["enum"], ["CALL", "CALL_AGAIN", "NO_ANSWER", "SENT_IN", "REMOVE"])
        for action in request["properties"]["action"]["enum"]:
            self.assertIn('"%s"' % action, self.handler)
        # a hospital may add its own reasons (V1621), so the contract gives the form of a code and names the standard ones;
        # the handler has the same form, the same standard codes, and refuses a code that is on neither list
        reason = request["properties"]["reasonCode"]
        self.assertNotIn("enum", reason)
        self.assertIn('!code.matches("%s")' % reason["pattern"].strip("^$"), self.handler)
        standard = re.search(r"REMOVE_REASONS=Set\.of\((.*?)\);", self.handler).group(1)
        named = re.search(r"A standard code \((.*?)\)", reason["description"]).group(1)
        self.assertEqual(set(re.findall(r'"([A-Z_]+)"', standard)), set(named.split(", ")))
        self.assertIn('if(desk.equals("REMOVE")&&!REMOVE_REASONS.contains(b.get("reasonCode"))&&!ArrivalOption.QUEUE_REMOVE_REASONS.has(db.options(),(String)b.get("reasonCode")))throw new IllegalArgumentException("reasonCode");', self.handler)


if __name__ == "__main__":
    unittest.main()
