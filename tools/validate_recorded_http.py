#!/usr/bin/env python3
"""Check recorded HTTP exchanges of a RUNNING service against an OpenAPI 3.1 contract.

Usage
  python tools/validate_recorded_http.py CONTRACT.json RECORDED.jsonl [--today] [--coverage]
  python tools/validate_recorded_http.py --self-test

RECORDED.jsonl holds one JSON object per line, one per request made to the service:
  {"method": "POST",
   "path": "/api/v1/triage/consultation-queue/<uuid>",   the path as called, with its query string if any
   "status": 200,
   "requestBody": {...} or null,
   "responseBody": {...} or null,
   "responseHeaders": {"X-Request-ID": "..."} or null}
A body may be the parsed JSON value or the JSON text as a string. null (or "") means no body.

Each record is matched to an operation by method and path template (the contract's server path prefix,
for example /api/v1, is put in front of every path). The run fails, and every failing record is listed, when
  - the path matches no operation of the contract;
  - the status is not documented for that operation;
  - the response body does not validate against the schema of that status (JSON Schema 2020-12);
  - a response header the contract marks as required is missing or invalid (only when headers were recorded);
  - for an accepted request (2xx): the request body, a query parameter or a path parameter does not validate
    against the contract. A refused request (4xx/5xx) is expected to break the request schema, so only its
    answer is checked.
A path called with a method the contract does not document is accepted only when the path item carries
`x-method-not-allowed` and the answer is exactly that status and code.

--today      validate against the contract with every element marked `x-status: planned-first-delivery`
             removed: use it to prove that a service deployed before a delivery matches what the contract
             says exists today. Without it, planned elements are allowed but never required. For a contract
             in which nothing is marked planned (the triage-to-consultation contract since 1.1.0) the two
             modes are the same check, and the summary line says so.
--coverage   also list the operations and documented statuses that no record exercised (information only).

Exit status: 0 all records conform; 1 at least one record fails (or the file holds no record); 2 usage error.
Needs the `jsonschema` package, version 4.18 or later (`pip install jsonschema`). Nothing else.
"""
import argparse
import copy
import datetime
import json
import re
import sys
import uuid
from urllib.parse import parse_qsl, unquote, urlsplit

try:
    from jsonschema import Draft202012Validator, FormatChecker
    from referencing import Registry, Resource
    from referencing.jsonschema import DRAFT202012
except ImportError as missing:  # pragma: no cover - reported to the operator
    sys.stderr.write("validate_recorded_http needs jsonschema 4.18 or later: pip install jsonschema (%s)\n" % missing)
    sys.exit(2)

PLANNED = "planned-first-delivery"
METHODS = ("get", "put", "post", "delete", "options", "head", "patch", "trace")
BASE = "urn:medicuria:contract"


# ---- contract preparation

def strip_planned(node, mark=PLANNED):
    """A deep copy of the contract without the elements marked x-status == mark.

    A marked object is removed from the object or the list that holds it. A value list beside an `enum`,
    written as "x-planned-values": {"x-status": mark, "values": [...]}, removes those values from the enum.
    """
    def is_planned(value):
        return isinstance(value, dict) and value.get("x-status") == mark

    def walk(value):
        if isinstance(value, list):
            return [walk(item) for item in value if not is_planned(item)]
        if not isinstance(value, dict):
            return value
        out = {}
        planned_values = value.get("x-planned-values")
        for key, child in value.items():
            if key == "x-planned-values" and is_planned(child):
                continue
            if is_planned(child):
                continue
            out[key] = walk(child)
        if is_planned(planned_values) and isinstance(out.get("enum"), list):
            out["enum"] = [v for v in out["enum"] if v not in planned_values.get("values", [])]
        return out

    return walk(copy.deepcopy(node))


def planned_count(node, mark=PLANNED):
    """How many elements of the contract carry x-status == mark."""
    if isinstance(node, dict):
        return (1 if node.get("x-status") == mark else 0) + sum(planned_count(child, mark) for child in node.values())
    if isinstance(node, list):
        return sum(planned_count(child, mark) for child in node)
    return 0


def server_prefixes(doc):
    """The path part of each server URL ('' when the contract names no server)."""
    prefixes = []
    for server in doc.get("servers") or [{"url": ""}]:
        url = server.get("url", "")
        for name, variable in (server.get("variables") or {}).items():
            url = url.replace("{" + name + "}", str(variable.get("default", "")))
        path = urlsplit(url).path if "://" in url else url
        prefixes.append(path.rstrip("/"))
    return prefixes or [""]


def _template_regex(template):
    parts = re.split(r"(\{[^/{}]+\})", template)
    pattern, names = "", []
    for part in parts:
        if part.startswith("{") and part.endswith("}"):
            names.append(part[1:-1])
            pattern += "([^/]+)"
        else:
            pattern += re.escape(part)
    return re.compile("^" + pattern + "$"), names


def _retarget(schema):
    """The schema with every local reference pointed at the registered contract document."""
    if isinstance(schema, list):
        return [_retarget(item) for item in schema]
    if isinstance(schema, dict):
        return {key: (BASE + value if key == "$ref" and isinstance(value, str) and value.startswith("#") else _retarget(value))
                for key, value in schema.items()}
    return schema


def _format_checker():
    checker = FormatChecker(formats=())

    @checker.checks("uuid")
    def _uuid(value):
        if not isinstance(value, str):
            return True
        try:
            return str(uuid.UUID(value)) == value.lower() and len(value) == 36
        except ValueError:
            return False

    @checker.checks("date-time")
    def _date_time(value):
        if not isinstance(value, str):
            return True
        m = re.fullmatch(r"(\d{4}-\d{2}-\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(\.\d+)?([Zz]|[+-]\d{2}:\d{2})", value)
        if not m or int(m.group(2)) > 23 or int(m.group(3)) > 59 or int(m.group(4)) > 60:
            return False
        try:
            datetime.date.fromisoformat(m.group(1))
            return True
        except ValueError:
            return False

    @checker.checks("date")
    def _date(value):
        if not isinstance(value, str):
            return True
        try:
            return bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", value)) and bool(datetime.date.fromisoformat(value))
        except ValueError:
            return False

    return checker


class Contract:
    def __init__(self, doc, today=False):
        self.doc = strip_planned(doc) if today else doc
        self.registry = Registry().with_resource(BASE, Resource(contents=self.doc, specification=DRAFT202012))
        self.formats = _format_checker()
        self.routes = []
        for prefix in server_prefixes(self.doc):
            for template, item in (self.doc.get("paths") or {}).items():
                regex, names = _template_regex(prefix + template)
                self.routes.append((regex, names, template, item))
        # the most literal template wins when two match
        self.routes.sort(key=lambda r: (r[2].count("{"), -len(r[2])))
        self.seen = set()

    def resolve(self, node):
        """Follow a local $ref on a contract object (response, parameter, header, request body)."""
        hops = 0
        while isinstance(node, dict) and isinstance(node.get("$ref"), str) and node["$ref"].startswith("#/"):
            target = self.doc
            for part in node["$ref"][2:].split("/"):
                target = target[unquote(part).replace("~1", "/").replace("~0", "~")]
            node = target
            hops += 1
            if hops > 20:
                raise ValueError("reference loop")
        return node

    def errors(self, schema, value, what):
        validator = Draft202012Validator(_retarget(schema), registry=self.registry, format_checker=self.formats)
        found = []
        for error in sorted(validator.iter_errors(value), key=lambda e: list(e.absolute_path)):
            where = "/".join(str(p) for p in error.absolute_path)
            message = error.message if len(error.message) <= 240 else error.message[:240] + "..."
            if error.validator in ("oneOf", "anyOf") and error.context:
                # name the reasons of the alternative that came closest, instead of only "not valid under any"
                branches = {}
                for sub in error.context:
                    branches.setdefault(sub.relative_schema_path[0], []).append(sub.message)
                closest = min(branches.values(), key=len)
                message += " (closest alternative: %s)" % "; ".join(m if len(m) <= 160 else m[:160] + "..." for m in closest[:3])
            found.append("%s%s: %s" % (what, " at " + where if where else "", message))
        return found

    def match(self, path):
        for regex, names, template, item in self.routes:
            m = regex.match(path)
            if m:
                return template, item, dict(zip(names, (unquote(v) for v in m.groups())))
        return None

    def parameters(self, item, operation):
        merged = {}
        for source in (item.get("parameters") or [], operation.get("parameters") or []):
            for parameter in source:
                parameter = self.resolve(parameter)
                merged[(parameter.get("in"), parameter.get("name"))] = parameter
        return merged


# ---- one record

def _body(raw):
    """(present, value, problem). Text is parsed as JSON; null and '' mean no body."""
    if raw is None or raw == "":
        return False, None, None
    if isinstance(raw, str):
        try:
            return True, json.loads(raw), None
        except ValueError:
            return True, None, "is not JSON"
    return True, raw, None


def _coerce(text, schema):
    kinds = schema.get("type")
    kinds = kinds if isinstance(kinds, list) else [kinds]
    if "integer" in kinds and re.fullmatch(r"-?\d+", text):
        return int(text)
    if "number" in kinds and re.fullmatch(r"-?\d+(\.\d+)?", text):
        return float(text)
    if "boolean" in kinds and text in ("true", "false"):
        return text == "true"
    return text


def check_record(contract, record):
    """The list of reasons this record does not conform (empty when it does)."""
    problems = []
    if not isinstance(record, dict):
        return ["the line is not a JSON object"]
    method, path, status = record.get("method"), record.get("path"), record.get("status")
    if not isinstance(method, str) or not isinstance(path, str) or isinstance(status, bool) or not isinstance(status, int):
        return ["method, path and an integer status are required"]
    split = urlsplit(path)
    matched = contract.match(split.path)
    if matched is None:
        return ["matches no operation: no path of the contract fits %s" % split.path]
    template, item, path_values = matched
    operation = item.get(method.lower()) if method.lower() in METHODS else None
    has_response, response_body, response_problem = _body(record.get("responseBody"))
    if not isinstance(operation, dict):
        refusal = item.get("x-method-not-allowed")
        outside = [m.upper() for m in (refusal or {}).get("methodsOutsideThisContract", [])]
        if isinstance(refusal, dict) and method.upper() not in outside and status == refusal.get("status") \
                and response_body == {"status": refusal.get("status"), "code": refusal.get("code")}:
            contract.seen.add((template, "(other method)", str(status)))
            return []
        return ["matches no operation: %s is not documented for %s" % (method.upper(), template)]

    responses = operation.get("responses") or {}
    key = str(status) if str(status) in responses else ("%dXX" % (status // 100) if "%dXX" % (status // 100) in responses else ("default" if "default" in responses else None))
    if key is None:
        return ["undocumented status %d for %s %s (documented: %s)" % (status, method.upper(), template, ", ".join(sorted(responses)))]
    contract.seen.add((template, method.lower(), key))
    response = contract.resolve(responses[key])

    media = (response.get("content") or {}).get("application/json")
    if media is None and response.get("content"):
        problems.append("the contract documents no application/json body for status %s" % key)
    elif media is None:
        if has_response:
            problems.append("response body present but the contract documents none for status %s" % key)
    elif not has_response:
        problems.append("response body missing for status %s" % key)
    elif response_problem:
        problems.append("response body " + response_problem)
    elif "schema" in media:
        problems += contract.errors(media["schema"], response_body, "response body")

    headers = record.get("responseHeaders")
    if isinstance(headers, dict):
        given = {str(k).lower(): v for k, v in headers.items()}
        for name, header in (response.get("headers") or {}).items():
            header = contract.resolve(header)
            value = given.get(name.lower())
            if isinstance(value, list):
                value = value[0] if value else None
            if value is None:
                if header.get("required"):
                    problems.append("response header %s is missing" % name)
            elif "schema" in header:
                problems += contract.errors(header["schema"], _coerce(str(value), contract.resolve(header["schema"])), "response header " + name)
        content_type = given.get("content-type")
        if media is not None and has_response and isinstance(content_type, str) and not content_type.lower().startswith("application/json"):
            problems.append("response Content-Type is %s, not application/json" % content_type)

    if 200 <= status < 300:
        parameters = contract.parameters(item, operation)
        for name, value in path_values.items():
            parameter = parameters.get(("path", name))
            if parameter and "schema" in parameter:
                problems += contract.errors(parameter["schema"], _coerce(value, contract.resolve(parameter["schema"])), "path parameter " + name)
        query = parse_qsl(split.query, keep_blank_values=True)
        for name, value in query:
            parameter = parameters.get(("query", name))
            if parameter is None:
                problems.append("query parameter %s is not documented for %s %s" % (name, method.upper(), template))
            elif "schema" in parameter:
                problems += contract.errors(parameter["schema"], _coerce(value, contract.resolve(parameter["schema"])), "query parameter " + name)
        sent = {name for name, _ in query}
        for (where, name), parameter in parameters.items():
            if where == "query" and parameter.get("required") and name not in sent:
                problems.append("required query parameter %s was not sent" % name)

        has_request, request_body, request_problem = _body(record.get("requestBody"))
        request = contract.resolve(operation.get("requestBody")) if operation.get("requestBody") else None
        if request is None:
            if has_request:
                problems.append("request body sent but the contract documents none")
        else:
            request_media = (request.get("content") or {}).get("application/json")
            if not has_request:
                if request.get("required"):
                    problems.append("request body missing")
            elif request_problem:
                problems.append("request body " + request_problem)
            elif request_media and "schema" in request_media:
                problems += contract.errors(request_media["schema"], request_body, "request body")
    return problems


def check_lines(contract, lines):
    """(records checked, [(line number, label, [reasons])])."""
    failures, checked = [], 0
    for number, line in enumerate(lines, 1):
        if not line.strip():
            continue
        checked += 1
        try:
            record = json.loads(line)
        except ValueError as bad:
            failures.append((number, "(unreadable line)", ["not JSON: %s" % bad]))
            continue
        problems = check_record(contract, record)
        if problems:
            label = "%s %s -> %s" % (record.get("method"), record.get("path"), record.get("status")) if isinstance(record, dict) else "(not an object)"
            failures.append((number, label, problems))
    return checked, failures


def uncovered(contract):
    missing = []
    for template, item in (contract.doc.get("paths") or {}).items():
        for method in METHODS:
            operation = item.get(method)
            if not isinstance(operation, dict):
                continue
            for status in sorted(operation.get("responses") or {}):
                if (template, method, status) not in contract.seen:
                    missing.append("%s %s -> %s" % (method.upper(), template, status))
    return missing


# ---- self-test

SELF_TEST_CONTRACT = {
    "openapi": "3.1.0",
    "info": {"title": "self-test", "version": "0"},
    "servers": [{"url": "https://{host}/api/v1", "variables": {"host": {"default": "example.invalid"}}}],
    "paths": {
        "/things": {
            "post": {
                "requestBody": {"required": True, "content": {"application/json": {"schema": {"$ref": "#/components/schemas/NewThing"}}}},
                "responses": {
                    "201": {"description": "created", "headers": {"X-Request-ID": {"$ref": "#/components/headers/RequestId"}},
                            "content": {"application/json": {"schema": {"$ref": "#/components/schemas/Thing"}}}},
                    "409": {"$ref": "#/components/responses/Conflict"},
                },
            },
            "get": {
                "parameters": [
                    {"name": "limit", "in": "query", "schema": {"type": "integer", "minimum": 1, "maximum": 5}},
                    {"x-status": PLANNED, "name": "scope", "in": "query", "schema": {"type": "string", "enum": ["mine"]}},
                ],
                "responses": {"200": {"description": "list", "content": {"application/json": {"schema": {"type": "array", "items": {"$ref": "#/components/schemas/Thing"}}}}}},
            },
        },
        "/things/{thingId}": {
            "x-method-not-allowed": {"status": 405, "code": "method_not_allowed"},
            "parameters": [{"name": "thingId", "in": "path", "required": True, "schema": {"type": "string", "format": "uuid"}}],
            "get": {
                "responses": {
                    "200": {"description": "one", "content": {"application/json": {"schema": {"$ref": "#/components/schemas/Thing"}}}},
                    "404": {"description": "none", "content": {"application/json": {"schema": {"allOf": [{"$ref": "#/components/schemas/Problem"}, {"properties": {"status": {"const": 404}, "code": {"enum": ["not_found"]}}}]}}}},
                },
            },
        },
    },
    "components": {
        "headers": {"RequestId": {"required": True, "schema": {"type": "string", "format": "uuid"}}},
        "responses": {"Conflict": {"description": "conflict", "content": {"application/json": {"schema": {"allOf": [{"$ref": "#/components/schemas/Problem"}, {"properties": {"status": {"const": 409}, "code": {"enum": ["stale", "reused"], "x-planned-values": {"x-status": PLANNED, "values": ["reused"]}}}}]}}}}},
        "schemas": {
            "Problem": {"type": "object", "additionalProperties": False, "required": ["status", "code"], "properties": {"status": {"type": "integer"}, "code": {"type": "string"}}},
            "NewThing": {"type": "object", "additionalProperties": False, "required": ["name"], "properties": {"name": {"type": "string", "minLength": 1}}},
            "Thing": {"type": "object", "additionalProperties": False, "required": ["id", "name", "at"],
                      "properties": {"id": {"type": "string", "format": "uuid"}, "name": {"type": "string"}, "at": {"type": ["string", "null"], "format": "date-time"},
                                     "owner": {"x-status": PLANNED, "type": "string"}}},
        },
    },
}


def self_test():
    one = "00000000-0000-4000-8000-000000000001"
    thing = {"id": one, "name": "a", "at": "2026-12-12T08:00:00Z"}
    rid = {"X-Request-ID": one}
    good = [
        ("accepted create", False, {"method": "POST", "path": "/api/v1/things", "status": 201, "requestBody": {"name": "a"}, "responseBody": thing, "responseHeaders": rid}),
        ("bodies given as JSON text", False, {"method": "POST", "path": "/api/v1/things", "status": 201, "requestBody": json.dumps({"name": "a"}), "responseBody": json.dumps(thing), "responseHeaders": {"x-request-id": one, "Content-Type": "application/json; charset=utf-8"}}),
        ("read by id", False, {"method": "GET", "path": "/api/v1/things/" + one, "status": 200, "requestBody": None, "responseBody": dict(thing, at=None), "responseHeaders": None}),
        ("documented refusal", False, {"method": "GET", "path": "/api/v1/things/" + one, "status": 404, "requestBody": None, "responseBody": {"status": 404, "code": "not_found"}, "responseHeaders": None}),
        ("refused request is not held to the request schema", False, {"method": "POST", "path": "/api/v1/things", "status": 409, "requestBody": {"nonsense": 1}, "responseBody": {"status": 409, "code": "stale"}, "responseHeaders": None}),
        ("documented query parameter", False, {"method": "GET", "path": "/api/v1/things?limit=2", "status": 200, "requestBody": None, "responseBody": [thing], "responseHeaders": None}),
        ("other method answered as the path item says", False, {"method": "DELETE", "path": "/api/v1/things/" + one, "status": 405, "requestBody": None, "responseBody": {"status": 405, "code": "method_not_allowed"}, "responseHeaders": None}),
        ("planned member allowed by default", False, {"method": "GET", "path": "/api/v1/things/" + one, "status": 200, "requestBody": None, "responseBody": dict(thing, owner="x"), "responseHeaders": None}),
        ("planned code allowed by default", False, {"method": "POST", "path": "/api/v1/things", "status": 409, "requestBody": None, "responseBody": {"status": 409, "code": "reused"}, "responseHeaders": None}),
        ("existing behaviour passes in today mode", True, {"method": "GET", "path": "/api/v1/things?limit=5", "status": 200, "requestBody": None, "responseBody": [thing], "responseHeaders": None}),
    ]
    bad = [
        ("unknown path", False, {"method": "GET", "path": "/api/v1/nothing", "status": 200, "requestBody": None, "responseBody": {}, "responseHeaders": None}),
        ("path without the server prefix", False, {"method": "GET", "path": "/things/" + one, "status": 200, "requestBody": None, "responseBody": thing, "responseHeaders": None}),
        ("undocumented method without a 405 answer", False, {"method": "DELETE", "path": "/api/v1/things/" + one, "status": 204, "requestBody": None, "responseBody": None, "responseHeaders": None}),
        ("undocumented method on a path without the 405 rule", False, {"method": "DELETE", "path": "/api/v1/things", "status": 405, "requestBody": None, "responseBody": {"status": 405, "code": "method_not_allowed"}, "responseHeaders": None}),
        ("undocumented status", False, {"method": "GET", "path": "/api/v1/things/" + one, "status": 500, "requestBody": None, "responseBody": {"status": 500, "code": "boom"}, "responseHeaders": None}),
        ("missing required member", False, {"method": "GET", "path": "/api/v1/things/" + one, "status": 200, "requestBody": None, "responseBody": {"id": one, "name": "a"}, "responseHeaders": None}),
        ("unknown member in a closed object", False, {"method": "GET", "path": "/api/v1/things/" + one, "status": 200, "requestBody": None, "responseBody": dict(thing, extra=1), "responseHeaders": None}),
        ("wrong type", False, {"method": "GET", "path": "/api/v1/things/" + one, "status": 200, "requestBody": None, "responseBody": dict(thing, name=7), "responseHeaders": None}),
        ("bad uuid format", False, {"method": "GET", "path": "/api/v1/things/" + one, "status": 200, "requestBody": None, "responseBody": dict(thing, id="not-a-uuid"), "responseHeaders": None}),
        ("bad date-time format", False, {"method": "GET", "path": "/api/v1/things/" + one, "status": 200, "requestBody": None, "responseBody": dict(thing, at="yesterday"), "responseHeaders": None}),
        ("undocumented error code", False, {"method": "GET", "path": "/api/v1/things/" + one, "status": 404, "requestBody": None, "responseBody": {"status": 404, "code": "gone"}, "responseHeaders": None}),
        ("problem status differs from the HTTP status", False, {"method": "GET", "path": "/api/v1/things/" + one, "status": 404, "requestBody": None, "responseBody": {"status": 400, "code": "not_found"}, "responseHeaders": None}),
        ("missing response body", False, {"method": "GET", "path": "/api/v1/things/" + one, "status": 200, "requestBody": None, "responseBody": None, "responseHeaders": None}),
        ("response body is not JSON", False, {"method": "GET", "path": "/api/v1/things/" + one, "status": 200, "requestBody": None, "responseBody": "<html>", "responseHeaders": None}),
        ("accepted request breaks the request schema", False, {"method": "POST", "path": "/api/v1/things", "status": 201, "requestBody": {"name": ""}, "responseBody": thing, "responseHeaders": rid}),
        ("accepted request without its body", False, {"method": "POST", "path": "/api/v1/things", "status": 201, "requestBody": None, "responseBody": thing, "responseHeaders": rid}),
        ("required response header missing", False, {"method": "POST", "path": "/api/v1/things", "status": 201, "requestBody": {"name": "a"}, "responseBody": thing, "responseHeaders": {}}),
        ("undocumented query parameter", False, {"method": "GET", "path": "/api/v1/things?page=2", "status": 200, "requestBody": None, "responseBody": [], "responseHeaders": None}),
        ("query parameter out of range", False, {"method": "GET", "path": "/api/v1/things?limit=9", "status": 200, "requestBody": None, "responseBody": [], "responseHeaders": None}),
        ("path parameter is not a uuid", False, {"method": "GET", "path": "/api/v1/things/abc", "status": 200, "requestBody": None, "responseBody": thing, "responseHeaders": None}),
        ("planned member refused in today mode", True, {"method": "GET", "path": "/api/v1/things/" + one, "status": 200, "requestBody": None, "responseBody": dict(thing, owner="x"), "responseHeaders": None}),
        ("planned code refused in today mode", True, {"method": "POST", "path": "/api/v1/things", "status": 409, "requestBody": None, "responseBody": {"status": 409, "code": "reused"}, "responseHeaders": None}),
        ("planned query parameter refused in today mode", True, {"method": "GET", "path": "/api/v1/things?scope=mine", "status": 200, "requestBody": None, "responseBody": [], "responseHeaders": None}),
        ("status is not an integer", False, {"method": "GET", "path": "/api/v1/things/" + one, "status": "200", "requestBody": None, "responseBody": thing, "responseHeaders": None}),
    ]
    contracts = {False: Contract(SELF_TEST_CONTRACT), True: Contract(SELF_TEST_CONTRACT, today=True)}
    wrong = []
    for name, today, record in good:
        problems = check_record(contracts[today], record)
        if problems:
            wrong.append("good record refused: %s: %s" % (name, "; ".join(problems)))
    for name, today, record in bad:
        if not check_record(contracts[today], record):
            wrong.append("bad record accepted: %s" % name)
    checked, failures = check_lines(contracts[False], [json.dumps(good[0][2]), "", "{not json", json.dumps(bad[0][2])])
    if checked != 3 or [number for number, _, _ in failures] != [3, 4]:
        wrong.append("line reading: expected 3 records with lines 3 and 4 failing, got %d and %s" % (checked, [n for n, _, _ in failures]))
    if "owner" in json.dumps(contracts[True].doc) or "reused" in json.dumps(contracts[True].doc) or "owner" not in json.dumps(SELF_TEST_CONTRACT):
        wrong.append("today mode did not remove the planned elements, or changed the original contract")
    if planned_count(SELF_TEST_CONTRACT) != 3 or planned_count(contracts[True].doc) != 0:
        wrong.append("planned elements are miscounted")
    # A contract in which nothing is marked planned: --today must be the same check as the normal mode.
    settled = strip_planned(SELF_TEST_CONTRACT)
    plain, today = Contract(settled), Contract(settled, today=True)
    if planned_count(settled) != 0 or today.doc != settled:
        wrong.append("today mode changed a contract in which nothing is planned")
    for name, _, record in good + bad:
        if check_record(plain, record) != check_record(today, record):
            wrong.append("with nothing planned the two modes disagree: %s" % name)
    for line in wrong:
        print("SELF-TEST FAILED: " + line)
    print("self-test: %d good records, %d bad records, %d wrong outcome(s)" % (len(good), len(bad), len(wrong)))
    return 1 if wrong else 0


def main(argv=None):
    parser = argparse.ArgumentParser(description="Check recorded HTTP exchanges against an OpenAPI 3.1 contract.", epilog="See the module docstring for the record format.")
    parser.add_argument("contract", nargs="?", help="the OpenAPI 3.1 contract (JSON)")
    parser.add_argument("recorded", nargs="?", help="the JSON Lines file of recorded exchanges")
    parser.add_argument("--today", action="store_true", help="remove every element marked planned-first-delivery before validating")
    parser.add_argument("--coverage", action="store_true", help="list documented operations and statuses that no record exercised")
    parser.add_argument("--self-test", action="store_true", help="run the built-in good and bad records and exit")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    if not args.contract or not args.recorded:
        parser.print_usage(sys.stderr)
        return 2
    try:
        with open(args.contract, encoding="utf-8") as handle:
            doc = json.load(handle)
        with open(args.recorded, encoding="utf-8") as handle:
            lines = handle.read().splitlines()
    except (OSError, ValueError) as unreadable:
        sys.stderr.write("cannot read input: %s\n" % unreadable)
        return 2
    if not str(doc.get("openapi", "")).startswith("3.1"):
        sys.stderr.write("the contract is not OpenAPI 3.1 (openapi: %r)\n" % doc.get("openapi"))
        return 2
    contract = Contract(doc, today=args.today)
    checked, failures = check_lines(contract, lines)
    for number, label, problems in failures:
        print("line %d: %s" % (number, label))
        for problem in problems:
            print("    - " + problem)
    if args.coverage:
        missing = uncovered(contract)
        print("not exercised by any record: %d documented operation/status pair(s)" % len(missing))
        for entry in missing:
            print("    . " + entry)
    planned = planned_count(doc)
    if planned == 0:
        mode = "contract (nothing in it is marked planned%s)" % (", so --today changes nothing" if args.today else "")
    else:
        mode = "contract as it is today (%d planned element(s) removed)" % planned if args.today else "full contract (%d planned element(s) allowed)" % planned
    print("%d record(s) checked against the %s: %d failed" % (checked, mode, len(failures)))
    if checked == 0:
        print("no record to check: this proves nothing")
        return 1
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
