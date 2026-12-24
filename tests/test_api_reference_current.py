"""The API pages under docs/api are current, their examples are valid, and their links resolve.

Static checks only: nothing is built, started or called. What this proves:
  1. docs/api/triage-to-consultation.md and the generated blocks of docs/api/README.md are exactly what
     tools/render_api_reference.py renders from the contracts today (the tool's --check), and the tool notices a change
     of the contract and refuses a keyword it cannot print;
  2. every example in the pages (curl request, JSON answer, recorded exchange) is marked, belongs to a documented
     operation, and validates against the contract's schemas; the generated page carries every example of the contract;
  3. every relative link in docs/api/*.md resolves to a file in the repository, and to an anchor when it names one;
  4. the hand-written pages name only refusal codes, state values, permissions and members that exist in the contract.

The schemas are checked with a small built-in JSON Schema checker (the keywords the contract uses, nothing else; an
unknown keyword fails the test), so the test needs the standard library only. When `jsonschema` 4.18 or later is
installed, every example is also checked with the functions of tools/validate_recorded_http.py and the two verdicts
must agree.

What this does NOT prove: that the running service answers as the pages say. That is the job of
tests/test_triage_to_consultation_contract.py (contract against the handler sources) and of
tools/validate_recorded_http.py run on exchanges recorded from a running service.

Engineering evidence only. Nothing here is clinical acceptance.
"""
import copy
import datetime
import importlib.util
import json
import re
import subprocess
import sys
import unittest
import uuid
from pathlib import Path
from urllib.parse import parse_qsl, urlsplit

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs" / "api"
CONTRACT_PATH = ROOT / "contracts" / "openapi" / "medicuria-triage-to-consultation-v1.json"
SPEC = json.loads(CONTRACT_PATH.read_text(encoding="utf-8"))
TOOL_PATH = ROOT / "tools" / "render_api_reference.py"
GENERATED = "triage-to-consultation.md"
HAND_WRITTEN = ("README.md", "SANDBOX.md")
METHODS = ("get", "put", "post", "delete", "options", "head", "patch", "trace")


def load(path, name):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


TOOL = load(TOOL_PATH, "render_api_reference")

try:  # the repository's own validator; it leaves with exit status 2 when jsonschema is not installed
    RECORDED = load(ROOT / "tools" / "validate_recorded_http.py", "validate_recorded_http")
    REAL = RECORDED.Contract(SPEC)
except (SystemExit, ImportError):
    RECORDED = REAL = None


def page(name):
    return (DOCS / name).read_text(encoding="utf-8").replace("\r\n", "\n")


# ---- a JSON Schema checker for exactly the keywords the contract uses

KEYWORDS = {"type", "$ref", "description", "properties", "required", "additionalProperties", "const", "oneOf", "enum", "minimum", "maximum",
            "format", "items", "maxLength", "minLength", "pattern", "allOf", "if", "then", "else", "not", "maxItems", "minItems", "uniqueItems",
            "discriminator", "default", "x-status", "x-planned-values"}
TYPES = {"string": lambda v: isinstance(v, str), "integer": lambda v: isinstance(v, int) and not isinstance(v, bool),
         "number": lambda v: isinstance(v, (int, float)) and not isinstance(v, bool), "boolean": lambda v: isinstance(v, bool),
         "null": lambda v: v is None, "array": lambda v: isinstance(v, list), "object": lambda v: isinstance(v, dict)}


def format_ok(name, value):
    if name == "uuid":
        try:
            return str(uuid.UUID(value)) == value.lower() and len(value) == 36
        except ValueError:
            return False
    if name == "date-time":
        m = re.fullmatch(r"(\d{4}-\d{2}-\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(\.\d+)?([Zz]|[+-]\d{2}:\d{2})", value)
        if not m or int(m.group(2)) > 23 or int(m.group(3)) > 59 or int(m.group(4)) > 60:
            return False
        name, value = "date", m.group(1)
    if name == "date":
        try:
            return bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", value)) and bool(datetime.date.fromisoformat(value))
        except ValueError:
            return False
    raise AssertionError("the built-in checker does not know the format %r" % name)


def target(ref, spec=SPEC):
    node = spec
    for part in ref[2:].split("/"):
        node = node[part.replace("~1", "/").replace("~0", "~")]
    return node


def follow(node, spec=SPEC):
    while isinstance(node, dict) and "$ref" in node:
        node = target(node["$ref"], spec)
    return node


def errors(schema, value, at="$", spec=SPEC):
    """The reasons value breaks schema (empty when it conforms)."""
    unknown = set(schema) - KEYWORDS
    assert not unknown, "the built-in checker does not know %s at %s: extend it before trusting this test" % (sorted(unknown), at)
    out = []
    if "$ref" in schema:
        out += errors(target(schema["$ref"], spec), value, at, spec)
    if "type" in schema:
        kinds = schema["type"] if isinstance(schema["type"], list) else [schema["type"]]
        if not any(TYPES[kind](value) for kind in kinds):
            out.append("%s: is not %s" % (at, " or ".join(kinds)))
    if "const" in schema and (value != schema["const"] or type(value) is not type(schema["const"])):
        out.append("%s: is not %r" % (at, schema["const"]))
    if "enum" in schema and not any(value == allowed and type(value) is type(allowed) for allowed in schema["enum"]):
        out.append("%s: %r is not one of the listed values" % (at, value))
    if TYPES["number"](value):
        if "minimum" in schema and value < schema["minimum"]:
            out.append("%s: below the minimum" % at)
        if "maximum" in schema and value > schema["maximum"]:
            out.append("%s: above the maximum" % at)
    if isinstance(value, str):
        if "minLength" in schema and len(value) < schema["minLength"]:
            out.append("%s: too short" % at)
        if "maxLength" in schema and len(value) > schema["maxLength"]:
            out.append("%s: too long" % at)
        if "pattern" in schema and not re.search(schema["pattern"], value):
            out.append("%s: does not match the pattern" % at)
        if "format" in schema and not format_ok(schema["format"], value):
            out.append("%s: is not a valid %s" % (at, schema["format"]))
    if isinstance(value, list):
        if "maxItems" in schema and len(value) > schema["maxItems"]:
            out.append("%s: too many items" % at)
        if "minItems" in schema and len(value) < schema["minItems"]:
            out.append("%s: too few items" % at)
        if schema.get("uniqueItems") and any(item in value[:index] for index, item in enumerate(value)):
            out.append("%s: an item twice" % at)
        if "items" in schema:
            for index, item in enumerate(value):
                out += errors(schema["items"], item, "%s[%d]" % (at, index), spec)
    if isinstance(value, dict):
        for name in schema.get("required", []):
            if name not in value:
                out.append("%s: %s is missing" % (at, name))
        properties = schema.get("properties", {})
        for name, member in value.items():
            if name in properties:
                out += errors(properties[name], member, "%s.%s" % (at, name), spec)
            elif schema.get("additionalProperties") is False:
                out.append("%s: %s is not a member of this body" % (at, name))
            elif isinstance(schema.get("additionalProperties"), dict):
                out += errors(schema["additionalProperties"], member, "%s.%s" % (at, name), spec)
    for index, part in enumerate(schema.get("allOf", [])):
        out += errors(part, value, at, spec)
    if "oneOf" in schema:
        matching = sum(1 for alternative in schema["oneOf"] if not errors(alternative, value, at, spec))
        if matching != 1:
            out.append("%s: matches %d of the alternatives, not exactly one" % (at, matching))
    if "not" in schema and not errors(schema["not"], value, at, spec):
        out.append("%s: matches what it must not match" % at)
    if "if" in schema:
        branch = "then" if not errors(schema["if"], value, at, spec) else "else"
        if branch in schema:
            out += errors(schema[branch], value, at, spec)
    return out


def verdict(testcase, schema, value, label):
    """Validate with the built-in checker and, when it is installed, with the repository's validator; they must agree."""
    mine = errors(schema, value)
    if REAL is not None:
        theirs = REAL.errors(schema, value, label)
        testcase.assertEqual(bool(mine), bool(theirs), "%s: the built-in checker and jsonschema disagree (%s / %s)" % (label, mine, theirs))
    return mine


# ---- the contract, indexed

def operations(spec=SPEC):
    out = {}
    for path, item in spec["paths"].items():
        for method in METHODS:
            if method in item:
                out[item[method]["operationId"]] = (path, method, item, item[method])
    return out


OPERATIONS = operations()
PREFIX = urlsplit(SPEC["servers"][0]["url"].replace("{cellHost}", "host")).path.rstrip("/")


def parameters(item, operation):
    merged = {}
    for source in (item.get("parameters") or [], operation.get("parameters") or []):
        for parameter in source:
            parameter = follow(parameter)
            merged[(parameter["in"], parameter["name"])] = parameter
    return merged


def media(node):
    return ((follow(node) or {}).get("content") or {}).get("application/json")


def contract_examples(spec=SPEC):
    """Every example of the contract as a marker tuple: (kind, operationId, ...)."""
    found = set()
    for op_id, (path, method, item, operation) in operations(spec).items():
        request = media(operation.get("requestBody")) if "requestBody" in operation else None
        if request:
            for name in request.get("examples") or {}:
                found.add(("request", op_id, name))
        else:
            found.add(("call", op_id))
        for status, response in operation["responses"].items():
            for name in (media(response) or {}).get("examples") or {}:
                found.add(("response", op_id, status, name))
    return found


# ---- the pages, parsed

MARK = re.compile(r"^\s*<!-- example: (request|response|call|record)((?: [A-Za-z0-9_.-]+)*) -->$")
FENCE = re.compile(r"^(\s*)```([A-Za-z0-9]*)\s*$")


def blocks(text):
    """[(language, content, marker or None, line number)] for every fenced block; a marker is the line just above the fence."""
    out, lines, index = [], text.split("\n"), 0
    while index < len(lines):
        opened = FENCE.match(lines[index])
        if not opened:
            index += 1
            continue
        above = index - 1
        while above >= 0 and not lines[above].strip():
            above -= 1
        marker = MARK.match(lines[above]) if above >= 0 else None
        end = index + 1
        while end < len(lines) and not lines[end].lstrip().startswith("```"):
            end += 1
        assert end < len(lines), "an unclosed code block starts at line %d" % (index + 1)
        indent = len(opened.group(1))  # a block inside a list item is indented; its content is read without that indent
        content = "\n".join(line[indent:] if not line[:indent].strip() else line for line in lines[index + 1:end])
        out.append((opened.group(2), content, (marker.group(1), *marker.group(2).split()) if marker else None, index + 1))
        index = end + 1
    return out


def prose(text):
    """The text without its fenced blocks."""
    out, inside = [], False
    for line in text.split("\n"):
        if line.lstrip().startswith("```"):
            inside = not inside
            continue
        if not inside:
            out.append(line)
    return "\n".join(out)


CURL = re.compile(r'curl\b.*?-X\s+([A-Z]+)\s+"\$MEDICURIA_API([^"]*)"', re.S)


def curl_parts(command):
    """(method, path template, query string, body or None) of one curl example."""
    found = CURL.search(command)
    assert found, "a curl example must read: curl ... -X METHOD \"$MEDICURIA_API/path\""
    method, address = found.group(1), found.group(2)
    path, _, query = address.partition("?")
    data = re.search(r"-d\s+'((?:[^']|'\\'')*)'", command)
    return method, path, query, json.loads(data.group(1).replace("'\\''", "'")) if data else None


def expected_curl_path(path, item, operation):
    for (where, name), _ in parameters(item, operation).items():
        if where == "path":
            path = path.replace("{%s}" % name, "$" + TOOL.env_name(name))
    return path


class Current(unittest.TestCase):
    def test_the_committed_pages_are_what_the_contracts_render(self):
        run = subprocess.run([sys.executable, str(TOOL_PATH), "--check"], capture_output=True, text=True, cwd=str(ROOT))
        self.assertEqual(run.returncode, 0, "run: python tools/render_api_reference.py\n" + run.stdout + run.stderr)
        self.assertEqual(page(GENERATED), TOOL.render_page(SPEC))
        self.assertIn("contract version %s" % SPEC["info"]["version"], page(GENERATED))

    def test_a_change_of_the_contract_changes_the_page(self):
        committed = page(GENERATED)

        def changed(mutate):
            spec = copy.deepcopy(SPEC)
            mutate(spec)
            return TOOL.render_page(spec)

        queue = "/triage/consultation-queue/{entryId}"

        def new_code(spec):
            spec["paths"][queue]["post"]["responses"]["409"]["content"]["application/json"]["schema"]["allOf"][1]["properties"]["code"]["enum"].append("brand_new_code")

        def new_limit(spec):
            spec["components"]["schemas"]["Rationale"]["maxLength"] += 1

        def new_permission(spec):
            spec["paths"][queue]["post"]["x-required-capabilities"]["conditional"][0]["allOf"].append("triage:something_else")

        def lost_example(spec):
            examples = spec["paths"][queue]["post"]["requestBody"]["content"]["application/json"]["examples"]
            del examples[sorted(examples)[0]]

        def new_version(spec):
            spec["info"]["version"] += ".1"

        for name, mutate in (("a new refusal code", new_code), ("a changed limit", new_limit), ("a new permission", new_permission),
                             ("a removed example", lost_example), ("a new version", new_version)):
            with self.subTest(change=name):
                self.assertNotEqual(changed(mutate), committed)

    def test_the_tool_refuses_what_it_cannot_print(self):
        for name, mutate in (
            ("schema keyword", lambda spec: spec["components"]["schemas"]["QueueActionRequest"].update({"maxProperties": 3})),
            ("operation extension", lambda spec: spec["paths"]["/triage/consultation-queue"]["post"].update({"x-rate-limit": "10/s"})),
            ("permission rule", lambda spec: spec["paths"]["/triage/consultation-queue"]["post"]["x-required-capabilities"].update({"noneOf": ["x:y"]})),
        ):
            with self.subTest(unknown=name):
                spec = copy.deepcopy(SPEC)
                mutate(spec)
                with self.assertRaises(SystemExit):
                    TOOL.render_page(spec)

    def test_the_front_page_keeps_every_generated_block(self):
        text = page("README.md")
        blocks_now = TOOL.front_blocks(SPEC)
        self.assertEqual(TOOL.refresh_front(text, blocks_now), text)
        for name in blocks_now:
            self.assertEqual(text.count("<!-- BEGIN GENERATED: %s -->" % name), 1, name)
        with self.assertRaises(SystemExit):
            TOOL.refresh_front(text.replace("<!-- BEGIN GENERATED: retry -->", "<!-- begin -->"), blocks_now)

    def test_the_contract_list_names_every_contract_file_with_its_openapi_version(self):
        text = page("README.md")
        # *.overrides.yaml are generator inputs laid over a contract, not contracts (the renderer skips them too)
        files = sorted(p for p in (ROOT / "contracts" / "openapi").iterdir() if p.suffix in (".json", ".yaml", ".yml") and not p.name.endswith(".overrides.yaml"))
        self.assertIn(CONTRACT_PATH, files)
        for path in files:
            if path == CONTRACT_PATH:
                continue
            raw = path.read_text(encoding="utf-8")
            declared = json.loads(raw)["openapi"] if path.suffix == ".json" else re.search(r"^openapi:\s*[\"']?([0-9.]+)", raw, re.M).group(1)
            self.assertIn("| [`%s`](../../contracts/openapi/%s) | %s |" % (path.name, path.name, declared), text)


class Checker(unittest.TestCase):
    """The built-in checker rejects what it should, so a passing example means something."""

    def test_it_knows_every_keyword_the_contract_uses(self):
        def walk(node, at):
            if isinstance(node, dict):
                self.assertFalse(set(node) - KEYWORDS, at)
                for key, value in node.items():
                    if key in ("properties",):
                        for name, member in value.items():
                            walk(member, at + "/" + name)
                    elif key in ("items", "not", "if", "then", "else") or (key == "additionalProperties" and isinstance(value, dict)):
                        walk(value, at + "/" + key)
                    elif key in ("allOf", "oneOf"):
                        for index, part in enumerate(value):
                            walk(part, "%s/%s/%d" % (at, key, index))
        for name, schema in SPEC["components"]["schemas"].items():
            walk(schema, name)

    def test_it_refuses_broken_bodies(self):
        receipt = {"$ref": "#/components/schemas/QueueActionResult"}
        good = {"entryId": "00000000-0000-4000-8000-0000000000e1", "state": "IN_CONSULTATION", "revision": 3, "encounterId": None, "replay": False}
        self.assertEqual(verdict(self, receipt, good, "good"), [])
        for name, bad in (
            ("missing member", {k: v for k, v in good.items() if k != "replay"}),
            ("unknown member", dict(good, extra=1)),
            ("wrong type", dict(good, revision="3")),
            ("true is not a whole number", dict(good, revision=True)),
            ("below the minimum", dict(good, revision=0)),
            ("unknown state", dict(good, state="PAUSED")),
            ("identifier in upper case", dict(good, entryId="00000000-0000-4000-8000-0000000000E1")),
            ("identifier that is not a UUID", dict(good, entryId="zzzzzzzz-0000-4000-8000-0000000000e1")),
        ):
            with self.subTest(case=name):
                self.assertTrue(verdict(self, receipt, bad, name))
        request = {"$ref": "#/components/schemas/QueueActionRequest"}
        self.assertEqual(verdict(self, request, {"action": "REMOVE", "expectedRevision": 2, "reason": "left"}, "remove"), [])
        self.assertTrue(verdict(self, request, {"action": "REMOVE", "expectedRevision": 2}, "remove without a reason"))
        admission = {"$ref": "#/components/schemas/QueueAdmission"}
        patient = "00000000-0000-4000-8000-0000000000a1"
        self.assertTrue(verdict(self, admission, {"patientId": patient, "source": "TRIAGE"}, "neither point nor token"))
        self.assertTrue(verdict(self, admission, {"patientId": patient, "source": "TRIAGE", "pointId": patient, "pointToken": "A" * 43}, "both point and token"))
        handoff = {"$ref": "#/components/schemas/Handoff"}
        self.assertTrue(verdict(self, handoff, {"outcome": "HELD", "pointId": patient}, "held without a reason"))
        self.assertTrue(verdict(self, handoff, {"outcome": "NONE", "pointId": patient}, "none with a point"))
        arrival = {"$ref": "#/components/schemas/TriageArrivalReceipt"}
        digest = "a" * 64
        self.assertEqual(verdict(self, arrival, {"revision": 1, "eventDigest": digest, "replay": False}, "arrival"), [])
        self.assertTrue(verdict(self, arrival, {"revision": 1, "eventDigest": digest, "replay": False, "handoff": {"outcome": "NONE", "pointId": None}}, "arrival with a handoff"))
        self.assertTrue(verdict(self, {"type": "string", "format": "date-time"}, "2026-13-01T00:00:00Z", "month 13"))

    def test_every_contract_example_breaks_when_it_is_damaged(self):
        for kind, op_id, *rest in sorted(contract_examples()):
            if kind == "call":
                continue
            path, method, item, operation = OPERATIONS[op_id]
            holder = media(operation["requestBody"]) if kind == "request" else media(operation["responses"][rest[0]])
            value = holder["examples"][rest[-1]]["value"]
            with self.subTest(example=(kind, op_id, *rest)):
                self.assertEqual(verdict(self, holder["schema"], value, "as written"), [])
                self.assertIsInstance(value, dict)
                self.assertTrue(verdict(self, holder["schema"], dict(value, **{"notAMember": 1}), "with an unknown member"))


class Examples(unittest.TestCase):
    def check_block(self, name, language, content, marker, line):
        where = "%s line %d" % (name, line)
        if marker is None:
            self.assertNotEqual(language, "json", "%s: a JSON block must be marked with <!-- example: ... --> so that it is validated" % where)
            self.assertNotIn("$MEDICURIA_API", content, "%s: a call to the API must be marked with <!-- example: ... -->" % where)
            return None
        kind, *words = marker
        if kind == "record":
            self.assertEqual(words, [], where)
            for number, row in enumerate(filter(None, (r.strip() for r in content.split("\n"))), 1):
                self.check_record(json.loads(row), "%s record %d" % (where, number))
            return marker
        self.assertIn(words[0] if words else None, OPERATIONS, "%s: unknown operation in %r" % (where, marker))
        path, method, item, operation = OPERATIONS[words[0]]
        if kind == "response":
            self.assertGreaterEqual(len(words), 2, where)
            self.assertEqual(language, "json", where)
            self.assertIn(words[1], operation["responses"], "%s: status %s is not documented for %s" % (where, words[1], words[0]))
            holder = media(operation["responses"][words[1]])
            self.assertEqual(verdict(self, holder["schema"], json.loads(content), where), [], where)
            return marker
        if language == "json":
            self.assertEqual(kind, "request", where)
            self.assertEqual(verdict(self, media(operation["requestBody"])["schema"], json.loads(content), where), [], where)
            return marker
        sent_method, sent_path, query, body = curl_parts(content)
        self.assertEqual(sent_method.lower(), method, where)
        self.assertEqual(sent_path, expected_curl_path(path, item, operation), where)
        self.assertIn('-H "Authorization: Bearer $MEDICURIA_TOKEN"', content, where)
        declared = parameters(item, operation)
        sent = dict(parse_qsl(query, keep_blank_values=True))
        for key, value in sent.items():
            self.assertIn(("query", key), declared, "%s: query parameter %s is not documented" % (where, key))
            if not value.startswith("$"):
                schema = declared[("query", key)]["schema"]
                if follow(schema).get("type") == "integer" and re.fullmatch(r"-?\d+", value):
                    value = int(value)  # a query value arrives as text
                self.assertEqual(verdict(self, schema, value, where), [], where)
        for (place, key), parameter in declared.items():
            if place == "query" and parameter.get("required"):
                self.assertIn(key, sent, "%s: the required query parameter %s is missing" % (where, key))
        if kind == "request":
            self.assertIsNotNone(body, "%s: a request example needs its body (-d '...')" % where)
            self.assertIn('-H "Content-Type: application/json"', content, where)
            self.assertEqual(verdict(self, media(operation["requestBody"])["schema"], body, where), [], where)
        else:
            self.assertEqual(kind, "call", where)
            self.assertIsNone(body, where)
            self.assertNotIn("requestBody", operation, "%s: %s takes a body, so its example must be a request" % (where, words[0]))
        return marker

    def check_record(self, record, where):
        """One recorded exchange in the format of tools/validate_recorded_http.py."""
        split = urlsplit(record["path"])
        matched = None
        for path, item in SPEC["paths"].items():
            pattern = "^" + re.sub(r"\\\{[^/]+?\\\}", "([^/]+)", re.escape(PREFIX + path)) + "$"
            if re.match(pattern, split.path) and record["method"].lower() in item:
                matched = (item, item[record["method"].lower()])
        self.assertIsNotNone(matched, "%s: %s %s is no operation of the contract" % (where, record["method"], split.path))
        item, operation = matched
        self.assertIn(str(record["status"]), operation["responses"], where)
        holder = media(operation["responses"][str(record["status"])])
        self.assertEqual(verdict(self, holder["schema"], record["responseBody"], where), [], where)
        if 200 <= record["status"] < 300 and "requestBody" in operation:
            self.assertEqual(verdict(self, media(operation["requestBody"])["schema"], record["requestBody"], where), [], where)
        if RECORDED is not None:
            self.assertEqual(RECORDED.check_record(REAL, record), [], where)

    def test_every_example_in_every_page_is_marked_and_valid(self):
        names = sorted(p.name for p in DOCS.glob("*.md"))
        self.assertEqual(set(names), {GENERATED, *HAND_WRITTEN})
        for name in names:
            text = page(name)
            marked = [m for m in (MARK.match(line) for line in text.split("\n")) if m]
            found = [self.check_block(name, *block) for block in blocks(text)]
            self.assertEqual(len(marked), len([m for m in found if m]), "%s: an example marker is not followed by its code block" % name)

    def test_the_generated_page_carries_every_example_of_the_contract(self):
        in_page = {marker for _, _, marker, _ in blocks(page(GENERATED)) if marker}
        self.assertEqual(in_page, contract_examples())
        self.assertGreaterEqual(len(in_page), 2 * len(OPERATIONS), "every operation has a request and an expected answer")

    def test_every_operation_has_its_section_with_permissions_refusals_and_retry(self):
        text = page(GENERATED)
        for op_id, (path, method, item, operation) in OPERATIONS.items():
            with self.subTest(operation=op_id):
                start = text.index('<a id="%s"></a>' % TOOL.anchor("op", op_id))
                following = text.find('<a id="op-', start + 1)
                section = text[start:following if following != -1 else len(text)]
                self.assertIn("### %s `%s`" % (method.upper(), path), section)
                for heading in ("#### Who may call it", "#### Request", "#### Answers", "#### Refusals", "#### After a lost reply", "#### Examples"):
                    self.assertIn(heading, section)
                self.assertIn(operation["x-retry"]["afterLostReply"], section)
                for status, response in operation["responses"].items():
                    self.assertRegex(section, r"(\*\*HTTP %s\.\*\*|\n\| %s \|)" % (status, status))
                    schema = (media(response) or {}).get("schema", {})
                    for part in schema.get("allOf", []):
                        for refusal in ((part.get("properties") or {}).get("code") or {}).get("enum", []):
                            self.assertIn("`%s`" % refusal, section)


# ---- links

LINK = re.compile(r"(?<!\!)\[[^\]]*\]\(([^)\s]+)\)")


def anchors(text):
    found = set(re.findall(r'<a id="([^"]+)"></a>', text))
    for heading in re.findall(r"^#{1,6}\s+(.+?)\s*$", prose(text), re.M):
        slug = re.sub(r"[^\w\- ]", "", re.sub(r"`", "", heading).lower()).replace(" ", "-")
        found.add(slug)
    return found


class Links(unittest.TestCase):
    def test_every_relative_link_resolves(self):
        checked = 0
        for path in sorted(DOCS.glob("*.md")):
            text = prose(page(path.name))
            # inline code is emptied first, so a pattern or a body shown as code is never read as a link; [`name`](target) stays a link
            for link in LINK.findall(re.sub(r"`[^`\n]*`", "``", text)):
                if re.match(r"^[a-z][a-z0-9+.-]*:", link):
                    continue
                file_part, _, fragment = link.partition("#")
                destination = (path.parent / file_part).resolve() if file_part else path
                with self.subTest(page=path.name, link=link):
                    self.assertTrue(destination.exists(), "%s links to %s, which does not exist" % (path.name, link))
                    self.assertTrue(ROOT.resolve() in destination.parents or destination == ROOT.resolve(), "the link leaves the repository")
                    if fragment:
                        self.assertEqual(destination.suffix, ".md", "an anchor is checked only in a Markdown page")
                        self.assertIn(fragment, anchors(destination.read_text(encoding="utf-8").replace("\r\n", "\n")), "%s: no anchor #%s in %s" % (path.name, fragment, destination.name))
                checked += 1
        self.assertGreater(checked, 100)

    def test_every_repository_path_named_in_the_hand_written_pages_exists(self):
        for name in HAND_WRITTEN:
            for token in set(re.findall(r"`([^`\n]+)`", prose(page(name)))):
                if re.fullmatch(r"(?:\.github|apps|contracts|deploy|docs|registers|services|tests|tools)/[A-Za-z0-9_./\[\]-]+", token):
                    with self.subTest(page=name, path=token):
                        self.assertTrue((ROOT / token).exists(), "%s names %s, which does not exist" % (name, token))


# ---- the words of the hand-written pages

def strings(node):
    if isinstance(node, dict):
        for value in node.values():
            yield from strings(value)
    elif isinstance(node, list):
        for value in node:
            yield from strings(value)
    elif isinstance(node, str):
        yield node


def member_names(node):
    if isinstance(node, dict):
        for key, value in node.items():
            if key == "properties" and isinstance(value, dict):
                yield from value
            yield from member_names(value)
    elif isinstance(node, list):
        for value in node:
            yield from member_names(value)


class Vocabulary(unittest.TestCase):
    """A hand-written page may only name codes, states, permissions and members that the contract has."""

    # words that are not contract vocabulary, with the reason each may appear in code style
    OTHER_UPPER = {"GET", "POST", "PUT", "DELETE", "JSON", "UUID", "HTTP", "HTTPS", "TLS",
                   "DEMO_WEB_ORIGIN"}                                 # a setting of deploy/synthetic/e2e/demo-session.mjs
    OTHER_CAMEL = {"requestBody", "responseBody", "responseHeaders",  # the record format of tools/validate_recorded_http.py
                   "signIn"}                                          # the function of deploy/synthetic/e2e/demo-session.mjs
    OTHER_SNAKE = {"login_hint", "client_secret", "client_id"}        # sign-in parameters of the test stack's issuer

    def test_hand_written_pages_use_only_the_contracts_words(self):
        tool = TOOL.Reference(SPEC)
        codes = set(tool.all_codes())
        values = {v for v in strings(SPEC["components"]["schemas"]) if re.fullmatch(r"[A-Z][A-Z_]+", v)}
        values |= {t.get("action") for _, (_, _, _, op) in OPERATIONS.items() for t in op.get("x-state-transitions") or []}
        capability_text = " ".join(strings([op["x-required-capabilities"] for _, _, _, op in OPERATIONS.values()]))
        permissions = set(re.findall(r"[a-z_]+:[a-z_-]+|(?:note|encounter|observation)\.[a-z_.]*[a-z]", capability_text))
        members = set(member_names(SPEC)) | set(OPERATIONS) | {p["name"] for _, _, item, op in OPERATIONS.values() for p in parameters(item, op).values()}
        members |= {example[-1] for example in contract_examples() if example[0] != "call"}  # the names of the contract's examples
        variables = {TOOL.env_name(name) for (_, name) in {key for _, _, item, op in OPERATIONS.values() for key in parameters(item, op)}}
        for name in HAND_WRITTEN:
            text = TOOL.BLOCK.sub("", page(name))
            for token in sorted(set(re.findall(r"`([^`\n]+)`", prose(text)))):
                with self.subTest(page=name, word=token):
                    if re.fullmatch(r"[a-z]+(?:_[a-z]+)+", token):
                        self.assertTrue(token in codes | self.OTHER_SNAKE, "`%s` is not a refusal code of the contract" % token)
                    elif re.fullmatch(r"[A-Z][A-Z_]{2,}", token) and not token.startswith("MEDICURIA_") and token not in variables:
                        self.assertTrue(token in values | self.OTHER_UPPER, "`%s` is not a state, action or value of the contract" % token)
                    elif re.fullmatch(r"[a-z_]+:[a-z_-]+|(?:note|encounter|observation)\.[a-z_.]+", token):
                        self.assertTrue(token in permissions, "`%s` is not a permission named by the contract" % token)
                    elif re.fullmatch(r"[a-z]+(?:[A-Z][a-z0-9]*)+", token):
                        self.assertTrue(token in members | self.OTHER_CAMEL, "`%s` is not a member, parameter, operation or example of the contract" % token)

    def test_the_pages_are_plain_text(self):
        for path in sorted(DOCS.glob("*.md")):
            text = page(path.name)
            with self.subTest(page=path.name):
                self.assertNotRegex(text, "[‒–—―]", "no dash other than the hyphen")
                self.assertFalse(path.read_bytes().startswith(b"\xef\xbb\xbf"))
                self.assertTrue(text.endswith("\n"))


if __name__ == "__main__":
    print("jsonschema cross-check: %s" % ("on (tools/validate_recorded_http.py imported)" if REAL is not None else
          "OFF (jsonschema 4.18 or later is not installed); examples are checked with the built-in checker only"))
    unittest.main()
