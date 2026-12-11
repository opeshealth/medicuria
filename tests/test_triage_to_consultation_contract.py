"""Triage -> doctor's queue -> consultation: the hand-written API contract against the handler sources.

Static checks only: nothing is built, started or called. The contract is contracts/openapi/medicuria-triage-to-consultation-v1.json.
It describes the service as it behaves today plus the elements of the first delivery, which are marked
`x-status: planned-first-delivery`. This test proves three things:
  1. the contract is well formed and complete (every operation has its schemas, problems, permissions, retry rule);
  2. everything that is NOT marked planned agrees with the Java handlers (routes, methods, problem codes, enums, permissions);
  3. the planned elements are exactly the pinned list below, so a new element cannot slip in unmarked or unreviewed.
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
        "paths": ["/triage/consultation-points", "/triage/consultation-queue", "/triage/consultation-queue/{entryId}", "/triage/consultation-queue/{entryId}/triage"],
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

# Every element of the first delivery. Adding, removing or moving one must be a reviewed change of this list.
PLANNED_POINTERS = {
    "/components/schemas/Handoff",
    "/components/schemas/CommandReceipt/properties/handoff",
    "/components/schemas/TriageAssessmentAttest/properties/reference",
    "/components/schemas/QueueAdmissionExisting/properties/moved",
    "/components/schemas/ConsultationQueueEntry/properties/startedBy",
    "/components/schemas/QueueActionRequest/properties/commandId",
    "/components/schemas/QueueActionResult/properties/encounterId",
    "/components/schemas/QueueActionResult/properties/replay",
    "/paths/~1triage~1consultation-queue/get/parameters/1",
    "/paths/~1triage~1consultation-queue/post/responses/409/content/application~1json/schema/allOf/1/properties/code/x-planned-values",
    "/paths/~1triage~1consultation-queue~1{entryId}/post/responses/409/content/application~1json/schema/allOf/1/properties/code/x-planned-values",
    "/paths/~1triage~1patients~1{patientId}~1cases~1{caseId}~1commands/post/x-state-transitions/8",
    "/paths/~1triage~1consultation-queue/post/x-state-transitions/3",
    "/paths/~1triage~1consultation-queue/post/x-retry/planned",
    "/paths/~1triage~1consultation-queue~1{entryId}/post/x-required-capabilities/planned",
    "/paths/~1triage~1consultation-queue~1{entryId}/post/x-state-transitions/5",
    "/paths/~1triage~1consultation-queue~1{entryId}/post/x-retry/planned",
    "/paths/~1triage~1patients~1{patientId}~1cases~1{caseId}~1commands/post/requestBody/content/application~1json/examples/signAndSend",
    "/paths/~1triage~1patients~1{patientId}~1cases~1{caseId}~1commands/post/responses/200/content/application~1json/examples/signedAndQueued",
    "/paths/~1triage~1patients~1{patientId}~1cases~1{caseId}~1commands/post/responses/200/content/application~1json/examples/signedAndHeld",
    "/paths/~1triage~1consultation-queue/post/responses/200/content/application~1json/examples/moved",
    "/paths/~1triage~1consultation-queue~1{entryId}/post/requestBody/content/application~1json/examples/startWithCommandId",
    "/paths/~1triage~1consultation-queue~1{entryId}/post/responses/200/content/application~1json/examples/startedWithVisit",
    "/paths/~1triage~1consultation-queue~1{entryId}/post/responses/200/content/application~1json/examples/startRepeated",
}
PLANNED_CODES = {("/triage/consultation-queue", "post", "409"): {"in_consultation", "already_consulted"},
                 ("/triage/consultation-queue/{entryId}", "post", "409"): {"command_id_reused"}}
OPERATION_IDS = {
    ("post", "/triage/patients/{patientId}/cases/{caseId}/intake"): "recordTriageArrival",
    ("post", "/triage/patients/{patientId}/cases/{caseId}/commands"): "sendTriageCommand",
    ("get", "/triage/facility-queue"): "listTriageQueue",
    ("get", "/triage/consultation-points"): "listConsultationPoints",
    ("post", "/triage/consultation-queue"): "sendToConsultationPoint",
    ("get", "/triage/consultation-queue"): "listConsultationQueue",
    ("post", "/triage/consultation-queue/{entryId}"): "actOnConsultationTicket",
    ("get", "/triage/consultation-queue/{entryId}/triage"): "readTriageForTicket",
    ("get", "/triage/consultation-patients/{entryId}"): "readPatientForTicket",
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
        self.assertNotIn(b"\r", RAW)
        self.assertFalse(RAW.startswith(b"\xef\xbb\xbf"))
        self.assertTrue(RAW.endswith(b"}\n"))

    def test_it_is_openapi_3_1_0_version_1_0_0_under_api_v1(self):
        self.assertEqual(SPEC["openapi"], "3.1.0")
        self.assertEqual(SPEC["info"]["version"], "1.0.0")
        self.assertEqual(len(SPEC["servers"]), 1)
        self.assertTrue(SPEC["servers"][0]["url"].endswith("/api/v1"))
        self.assertEqual(SPEC["components"]["securitySchemes"]["bearerAuth"], {**SPEC["components"]["securitySchemes"]["bearerAuth"], "type": "http", "scheme": "bearer"})
        self.assertEqual(SPEC["security"], [{"bearerAuth": []}])

    def test_the_operations_are_exactly_the_fourteen_of_the_workflow(self):
        self.assertEqual({(m, p): o.get("operationId") for p, m, o in ops()}, OPERATION_IDS)
        self.assertEqual(len(set(OPERATION_IDS.values())), 14)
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
        self.assertNotRegex(re.sub(uuid, "", text), r"@|\+237|\b\d{7,}\b", "no e-mail address, phone number or real-looking number in an example")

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
        self.assertGreaterEqual(checked, 30)


# ---- 2. what is not marked planned agrees with the handlers

class Routes(unittest.TestCase):
    def test_every_handler_is_mounted_in_the_production_composition_root(self):
        for name, entry in HANDLERS.items():
            with self.subTest(handler=name):
                self.assertEqual(COMPOSITION.count(entry["wired"]), 1)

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
            "facility-queue": ('if(!"GET".equals(x.getRequestMethod())){fail(x,405,"method_not_allowed",rid);return;}', {"get"}, "method_not_allowed"),
            "consultation": ('if(read?point!=null||entry!=null&&!clinical:!"POST".equals(method)||resolve||candidates||clinical){refuse(x,405,"method_not_allowed",rid);return;}', None, "method_not_allowed"),
            "consultation-patients": ('if(!"GET".equals(x.getRequestMethod())){refuse(x,405,"method_not_allowed",rid);return;}', {"get"}, "method_not_allowed"),
            "provisioning": ('if(!x.getRequestMethod().equals("POST")){reply(x,405,"method_not_allowed",rid);return;}', {"post"}, "method_not_allowed"),
            "encounter": ('if(!exchange.getRequestMethod().equals(write?"POST":"GET"))return 405;', None, "invalid_request"),
        }
        expected = {
            "/triage/consultation-points": {"get"},  # POST creates a point: declared as outside this contract
            "/triage/consultation-queue": {"get", "post"},
            "/triage/consultation-queue/{entryId}": {"post"},
            "/triage/consultation-queue/{entryId}/triage": {"get"},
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
        self.assertEqual(codes(provision, "post", "409"), {"patient_merged", "state_conflict"})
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
                                     "state_conflict": 409, "point_inactive": 409, "serialization_conflict": 409, "invalid_request": 422, "constraint_violation": 422})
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
        for code in ("in_consultation", "already_consulted"):
            self.assertNotIn('"%s"' % code, queue_sources, "this code exists now: remove its planned mark")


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

    def test_held_reasons_are_those_the_eligibility_check_answers(self):
        self.assertEqual(re.findall(r'AWAITING_[A-Z]+="(AWAITING_[A-Z]+)"', java("triage/ConsultationEligibility.java")), self.schemas["HeldReason"]["enum"])
        self.assertEqual(TODAY["components"]["schemas"]["QueueAdmissionHeld"]["properties"]["state"], {"$ref": "#/components/schemas/HeldReason"})

    def test_the_eight_triage_actions_exist_and_carry_their_permission(self):
        mapping = self.schemas["TriageCommand"]["discriminator"]["mapping"]
        actions = ["FIRST_LOOK", "QUEUE_ENQUEUE", "PAYMENT_CHECK", "QUEUE_CALL", "ASSESSMENT_BEGIN", "ASSESSMENT_NARRATIVE", "OBSERVATION_RECORD", "ASSESSMENT_ATTEST"]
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

    def test_the_four_note_operations_exist_with_their_inputs(self):
        mapping = self.schemas["NoteCommand"]["discriminator"]["mapping"]
        self.assertEqual(list(mapping), ["note.create_draft", "note.title_draft", "note.set_section", "note.mark_confidential"])
        notes = java("longitudinal/NoteActions.java")
        screen = (ROOT / "apps/web/components/consultation/drawer-commands.ts").read_text(encoding="utf-8")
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
        today = TODAY["components"]["schemas"]["QueueActionRequest"]
        self.assertEqual(set(today["properties"]), {"action", "expectedRevision"} | set(act.group(1).replace('"', "").split(",")))
        self.assertEqual(set(self.schemas["QueueActionRequest"]["properties"]) - set(today["properties"]), {"commandId"})

    def test_answer_members_are_those_the_handlers_write(self):
        handler = java("triage/ConsultationHttpHandler.java")
        cases = {
            "QueueAdmissionCreated": 'map("entryId",r.entryId(),"created",r.created(),"state",r.state())',
            "QueueActionResult": 'map("entryId",entryId,"state",done.state(),"revision",done.revision())',
            "ConsultationQueuePage": 'map("entries",rows,"assignedPoints",assigned.size(),"hidden",hidden,"truncated",truncated)',
        }
        for schema, written in cases.items():
            with self.subTest(schema=schema):
                self.assertIn(written, handler)
                self.assertEqual(set(TODAY["components"]["schemas"][schema]["properties"]), set(re.findall(r'"([A-Za-z]+)",', written)))
        for schema in ("QueueAdmissionExisting", "QueueAdmissionHeld"):
            self.assertEqual(set(TODAY["components"]["schemas"][schema]["properties"]), {"entryId", "created", "state"})
        self.assertIn("r.entryId()==null?202:r.created()?201:200", handler)
        row = TODAY["components"]["schemas"]["ConsultationQueueEntry"]
        for member in row["properties"]:
            self.assertIn('"%s"' % member, handler, "the queue row member %s is not written by the handler" % member)
        self.assertNotIn('"startedBy"', handler, "startedBy exists now: remove its planned mark")
        for member in TODAY["components"]["schemas"]["TriageRecordForDoctor"]["properties"]:
            self.assertIn('"%s"' % member, handler)
        summary = java("longitudinal/LongitudinalHttpHandler.java")
        for schema in ("EncounterSummary", "NoteIndexEntry", "NoteIndexPage", "Note", "EncounterCommandReceipt"):
            for member in self.schemas[schema]["properties"]:
                self.assertIn('\\"%s\\"' % member, summary, "%s.%s" % (schema, member))
        for member in self.schemas["CommandReceipt"]["properties"]:
            if member != "handoff":
                self.assertIn('\\"%s\\"' % member, java("triage/TriageCommandHttpHandler.java"))
        self.assertNotIn("handoff", java("triage/TriageCommandHttpHandler.java"), "handoff exists now: remove its planned mark")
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
            "intake": ["triage"], "commands": ["triage"], "facility-queue": ["triage"], "consultation": ["triage"], "consultation-patients": ["triage"],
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

    def test_today_start_and_complete_are_open_to_queue_staff_and_the_tightening_is_planned(self):
        act = SPEC["paths"]["/triage/consultation-queue/{entryId}"]["post"]["x-required-capabilities"]
        self.assertEqual(act["anyOf"], ["triage:queue", "triage:receive"])
        self.assertEqual(act["planned"]["x-status"], PLANNED)
        self.assertEqual(act["planned"]["byAction"], {"START": ["triage:receive"], "COMPLETE": ["triage:receive"]})
        handler = java("triage/ConsultationHttpHandler.java")
        self.assertIn('need(a,"triage:queue","triage:receive")', handler)
        self.assertIn('if(!any(a,"triage:queue")&&db.point(current.pointId()).filter(p->mine(a,p)).isEmpty())throw new ConsultationJdbc.Refused("permission_denied");', handler)


# ---- 3. the first delivery is exactly the pinned list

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
        self.assertEqual(set(values(SPEC)), {PLANNED})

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
        scope = next(p for p in SPEC["paths"]["/triage/consultation-queue"]["get"]["parameters"] if p["name"] == "scope")
        self.assertFalse(scope["required"])
        self.assertEqual(scope["schema"]["enum"], ["mine-in-consultation"])

    def test_the_handoff_answer_has_the_three_outcomes(self):
        handoff = SPEC["components"]["schemas"]["Handoff"]
        self.assertEqual(handoff["properties"]["outcome"]["enum"], ["QUEUED", "HELD", "NONE"])
        self.assertEqual(handoff["properties"]["waitingReason"], {"$ref": "#/components/schemas/HeldReason"})
        self.assertEqual(sorted(handoff["required"]), ["outcome", "pointId"])
        self.assertNotIn("Handoff", TODAY["components"]["schemas"])
        self.assertNotIn("handoff", TODAY["components"]["schemas"]["CommandReceipt"]["properties"])
        self.assertNotIn("reference", TODAY["components"]["schemas"]["TriageAssessmentAttest"]["properties"])


if __name__ == "__main__":
    unittest.main()
