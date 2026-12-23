#!/usr/bin/env python3
"""Render the API reference of the triage-to-consultation workflow from its OpenAPI 3.1 contract.

Usage
  python tools/render_api_reference.py            write docs/api/triage-to-consultation.md and refresh the generated
                                                  blocks of docs/api/README.md
  python tools/render_api_reference.py --check    write nothing; exit 1 when a committed page differs from what the
                                                  contracts render today

What is generated, and from what
  docs/api/triage-to-consultation.md   the whole page, from contracts/openapi/medicuria-triage-to-consultation-v1.json
  docs/api/README.md                   only the text between `<!-- BEGIN GENERATED: name -->` and
                                       `<!-- END GENERATED: name -->`. The blocks are: contracts (every file in
                                       contracts/openapi with its OpenAPI version), permissions, states, retry and
                                       error-shape (from the workflow contract). The rest of that page is written by hand.

Nothing is copied by hand into this tool: every path, member, limit, permission, code and example comes from the contract
at run time. The tool stops with a message when the contract uses a keyword it does not know how to print, so that an
amendment is never silently left out of the page.

A page is documentation. It is not evidence that the service behaves as written: that is what
tests/test_triage_to_consultation_contract.py (contract against the handler sources) and tools/validate_recorded_http.py
(contract against recorded exchanges of a running service) are for.

Standard library only.
"""
import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONTRACT_DIR = ROOT / "contracts" / "openapi"
CONTRACT = CONTRACT_DIR / "medicuria-triage-to-consultation-v1.json"
PAGE = ROOT / "docs" / "api" / "triage-to-consultation.md"
FRONT = ROOT / "docs" / "api" / "README.md"
PAGE_NAME = PAGE.name
METHODS = ("get", "put", "post", "delete", "options", "head", "patch", "trace")
PLANNED_NOTE = "Planned: agreed but not yet implemented."

# Every keyword this tool knows how to print. Anything else stops the run.
SCHEMA_KEYS = {"type", "$ref", "description", "properties", "required", "additionalProperties", "const", "oneOf", "enum", "minimum",
               "maximum", "format", "items", "maxLength", "minLength", "pattern", "allOf", "if", "then", "else", "not", "maxItems",
               "minItems", "uniqueItems", "discriminator", "default", "x-status", "x-planned-values"}
OPERATION_KEYS = {"operationId", "tags", "summary", "description", "security", "x-required-capabilities", "x-state-transitions",
                  "x-retry", "parameters", "requestBody", "responses", "x-status"}
PATH_ITEM_KEYS = set(METHODS) | {"parameters", "x-method-not-allowed"}
CAPABILITY_KEYS = {"allOf", "anyOf", "byAction", "conditional", "patientAccess", "description"}
CONDITION_KEYS = {"when", "allOf", "anyOf", "assignedToPoint"}
TRANSITION_KEYS = {"resource", "action", "from", "to", "condition"}
RETRY_KEYS = {"strategy", "afterLostReply"}
NOT_ALLOWED_KEYS = {"status", "code", "description", "methodsOutsideThisContract"}
PARAMETER_KEYS = {"name", "in", "required", "description", "schema", "x-status"}
RESPONSE_KEYS = {"description", "headers", "content", "x-status"}
MEDIA_KEYS = {"schema", "examples"}
EXAMPLE_KEYS = {"summary", "value"}
# Component schemas printed in the "states" block of the front page, in this order. Each must exist in the contract.
STATE_SCHEMAS = ("TriageStage", "QueueEntryState", "Handoff", "HeldReason", "EncounterStage")


def stop(message):
    raise SystemExit("render_api_reference: " + message)


def known(node, allowed, where):
    extra = sorted(set(node) - allowed)
    if extra:
        stop("%s uses %s, which this tool does not know how to print. Teach the tool first, then render." % (where, ", ".join(extra)))


def code(value):
    """A value as inline code. JSON form for anything that is not plain text."""
    return "`%s`" % (value if isinstance(value, str) else json.dumps(value))


def cell(text):
    """Text made safe for one table cell."""
    return str(text).replace("|", "\\|").replace("\r", "").replace("\n", "<br>")


def table(header, rows):
    if not rows:
        return []
    out = ["| " + " | ".join(header) + " |", "|" + "|".join("---" for _ in header) + "|"]
    out += ["| " + " | ".join(cell(value) for value in row) + " |" for row in rows]
    return out + [""]


def anchor(*parts):
    return "-".join(re.sub(r"[^a-z0-9]+", "-", str(part).lower()).strip("-") for part in parts)


def words(items, joiner):
    items = list(items)
    if len(items) <= 1:
        return "".join(items)
    return ", ".join(items[:-1]) + " " + joiner + " " + items[-1]


def env_name(parameter):
    """patientId -> PATIENT_ID: the shell variable a curl example reads a path parameter from."""
    return re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "_", parameter).upper()


class Reference:
    def __init__(self, spec, link_prefix=""):
        self.spec = spec
        self.schemas = (spec.get("components") or {}).get("schemas") or {}
        self.link_prefix = link_prefix  # "" inside the reference page, the page name from another page
        self.named_used = set()

    # ---- references

    def target(self, ref):
        if not ref.startswith("#/"):
            stop("only references inside the contract are supported, found %s" % ref)
        node = self.spec
        for part in ref[2:].split("/"):
            part = part.replace("~1", "/").replace("~0", "~")
            if not isinstance(node, dict) or part not in node:
                stop("the reference %s does not resolve" % ref)
            node = node[part]
        return node

    def follow(self, node):
        """A response, parameter, header or request body with its $ref followed."""
        hops = 0
        while isinstance(node, dict) and "$ref" in node:
            node = self.target(node["$ref"])
            hops += 1
            if hops > 20:
                stop("reference loop")
        return node

    def schema_name(self, schema):
        ref = schema.get("$ref") if isinstance(schema, dict) else None
        return ref.rsplit("/", 1)[1] if isinstance(ref, str) and ref.startswith("#/components/schemas/") else None

    def is_value_type(self, name):
        """True for a named schema that is a plain value (text, number, list of words), not an object with members."""
        return "properties" not in self.flat(self.schemas[name], "#/components/schemas/" + name)

    def flat(self, schema, where):
        """The schema with its $ref followed and its allOf parts merged, for printing.

        allOf means every part applies, so the parts are merged member by member. Two parts that give one keyword two
        different values cannot be printed as one row, and stop the run.
        """
        if not isinstance(schema, dict):
            stop("%s is not a schema object" % where)
        known(schema, SCHEMA_KEYS, where)
        out = {}
        if "$ref" in schema:
            out.update(self.flat(self.target(schema["$ref"]), schema["$ref"]))
        for part_number, part in enumerate(schema.get("allOf", [])):
            part = self.flat(part, "%s/allOf/%d" % (where, part_number))
            for key, value in part.items():
                if key == "properties":
                    merged = dict(out.get("properties", {}))
                    for name, member in value.items():
                        merged[name] = {"allOf": [merged[name], member]} if name in merged else member
                    out["properties"] = merged
                elif key == "required":
                    out["required"] = list(dict.fromkeys(out.get("required", []) + value))
                elif key == "rules":
                    out["rules"] = out.get("rules", []) + value
                elif key == "description":
                    out.setdefault("description", value)
                elif key in out and out[key] != value:
                    stop("%s: allOf gives %s two values (%r and %r)" % (where, key, out[key], value))
                else:
                    out[key] = value
        rules = list(out.get("rules", []))
        for key, value in schema.items():
            if key in ("$ref", "allOf"):
                continue
            if key in ("if", "then", "else", "not"):
                continue
            if key == "oneOf" and self.is_rule_choice(value):
                rules.append({"oneOf": value})
                continue
            out[key] = value
        if "if" in schema:
            rules.append({key: schema[key] for key in ("if", "then", "else") if key in schema})
        elif "then" in schema or "else" in schema:
            stop("%s has then or else without if" % where)
        if "not" in schema:
            rules.append({"not": schema["not"]})
        if rules:
            out["rules"] = rules
        return out

    @staticmethod
    def is_rule_choice(alternatives):
        """A oneOf whose alternatives only add conditions (required, properties) is a rule, not a choice of type."""
        return all(isinstance(a, dict) and not ({"$ref", "type", "const", "enum", "oneOf", "allOf"} & set(a)) for a in alternatives)

    # ---- one value in words

    def limits(self, schema):
        out = []
        low, high = schema.get("minimum"), schema.get("maximum")
        if low is not None and high is not None:
            out.append("%s to %s" % (low, high))
        elif low is not None:
            out.append("at least %s" % low)
        elif high is not None:
            out.append("at most %s" % high)
        low, high = schema.get("minLength"), schema.get("maxLength")
        if low is not None and high is not None:
            out.append("%s to %s characters" % (low, high))
        elif low is not None:
            out.append("at least %s character%s" % (low, "" if low == 1 else "s"))
        elif high is not None:
            out.append("at most %s characters" % high)
        low, high = schema.get("minItems"), schema.get("maxItems")
        if low is not None:
            out.append("at least %s item%s" % (low, "" if low == 1 else "s"))
        if high is not None:
            out.append("at most %s items" % high)
        if schema.get("uniqueItems"):
            out.append("no item twice")
        if "pattern" in schema:
            out.append("pattern " + code(schema["pattern"]))
        if "default" in schema:
            out.append("default " + code(schema["default"]))
        return out

    def kind(self, schema, where):
        """The type and limits of a value, in words."""
        name = self.schema_name(schema)
        if name and set(schema) <= {"$ref", "description", "x-status"} and self.is_value_type(name):
            self.named_used.add(name)
            return "[%s](%s#%s)" % (name, self.link_prefix, anchor("type", name))
        flat = self.flat(schema, where)
        if "const" in flat:
            return "always " + code(flat["const"])
        if "enum" in flat:
            text = "one of " + ", ".join(code(json.dumps(v) if not isinstance(v, str) else v) for v in flat["enum"])
            planned = flat.get("x-planned-values")
            if isinstance(planned, dict) and planned.get("values"):
                text += " (planned, not yet implemented: %s)" % ", ".join(code(v) for v in planned["values"])
            return text
        if "oneOf" in flat:
            return " or ".join(self.kind(alternative, "%s/oneOf/%d" % (where, n)) for n, alternative in enumerate(flat["oneOf"]))
        kinds = flat.get("type")
        kinds = kinds if isinstance(kinds, list) else [kinds]
        parts = []
        for one in kinds:
            if one is None:
                parts.append("object" if "properties" in flat else "any value")
            elif one == "array":
                items = flat.get("items")
                if items is None:
                    parts.append("list")
                else:
                    inner = self.flat(items, where + "/items")
                    parts.append("list of objects" if "properties" in inner or inner.get("type") == "object" else "list of " + self.kind(items, where + "/items"))
            elif one == "string" and "format" in flat:
                parts.append("text (%s)" % flat["format"])
            elif one == "string":
                parts.append("text")
            elif one == "integer":
                parts.append("whole number")
            elif one == "boolean":
                parts.append("true or false")
            else:
                parts.append(one)
        return ", ".join([" or ".join(parts)] + self.limits(flat))

    # ---- rules (if/then/else, not, one-of conditions) in words

    def phrase(self, name, member, where, certain):
        """One condition on one member, in words. certain: the member is known to be present."""
        flat = {key: value for key, value in self.flat(member, where).items() if key != "description"}
        if not flat:
            return None
        subject = code(name) if certain else code(name) + ", if sent,"
        plain = {"null": "null", "string": "text", "integer": "a whole number", "number": "a number", "boolean": "true or false", "array": "a list", "object": "an object"}
        if "const" in flat:
            return "%s is %s" % (subject, code(flat["const"]))
        if set(flat) == {"type"}:
            kinds = flat["type"] if isinstance(flat["type"], list) else [flat["type"]]
            return "%s is %s" % (subject, " or ".join(plain.get(kind, kind) for kind in kinds))
        limits = self.limits(flat)
        if limits and not (set(flat) - {"minimum", "maximum", "minLength", "maxLength", "minItems", "maxItems", "uniqueItems", "pattern", "default"}):
            return "%s has %s" % (subject, ", ".join(limits))
        return "%s is %s" % (subject, self.kind(member, where))

    def conditions(self, schema, where, base_required=(), asking=False):
        """What a condition schema asks for, as short phrases.

        base_required: the members the enclosing object always has. asking: the schema is the `if` of a rule, where
        "present and equal to X" reads better as "is X".
        """
        known(schema, {"required", "properties", "not"}, where)
        out = []
        required = schema.get("required") or []
        properties = schema.get("properties") or {}
        named = [n for n in required if not (asking and n in properties)]
        if named:
            out.append("%s %s present" % (words([code(n) for n in named], "and"), "is" if len(named) == 1 else "are"))
        for name, member in properties.items():
            phrase = self.phrase(name, member, "%s/properties/%s" % (where, name), name in required or name in base_required)
            if phrase:
                out.append(phrase)
        if "not" in schema:
            inner = schema["not"]
            known(inner, {"required"}, where + "/not")
            names = [code(n) for n in inner["required"]]
            out.append("%s %s absent" % (words(names, "and"), "is" if len(names) == 1 else "are"))
        if not out:
            stop("%s: a condition this tool cannot put into words" % where)
        return out

    @staticmethod
    def never_sent(rules):
        """The members a body rules out altogether (not: {required: [...]} at the level of the body)."""
        return [name for rule in rules if set(rule) == {"not"} for name in rule["not"].get("required", [])]

    def rule_lines(self, rules, prefix, where, base_required=()):
        lines = []
        at = "In %s: " % code(prefix) if prefix else ""
        for number, rule in enumerate(rules):
            here = "%s/rule/%d" % (where, number)
            if "if" in rule:
                when = "; ".join(self.conditions(rule["if"], here + "/if", base_required, asking=True))
                if "then" in rule:
                    lines.append("- %sWhen %s: %s." % (at, when, "; ".join(self.conditions(rule["then"], here + "/then", base_required))))
                if "else" in rule:
                    lines.append("- %sIn every other case: %s." % (at, "; ".join(self.conditions(rule["else"], here + "/else", base_required))))
            elif "oneOf" in rule:
                lines.append("- %sExactly one of these holds:" % at)
                for n, alternative in enumerate(rule["oneOf"]):
                    lines.append("  - %s." % "; ".join(self.conditions(alternative, "%s/oneOf/%d" % (here, n), base_required)))
            elif "not" in rule:
                known(rule["not"], {"required"}, here + "/not")
                names = [code(n) for n in rule["not"]["required"]]
                lines.append("- %s%s %s never part of this body." % (at, words(names, "and"), "is" if len(names) == 1 else "are"))
        return lines

    # ---- members of a body

    def member_rows(self, schema, where, prefix="", required=None, own_description=None):
        """(rows, rule lines) for a body: one row per member, nested members with dotted names."""
        flat = self.flat(schema, where)
        description = own_description if own_description is not None else flat.get("description", "")
        if flat.get("x-status"):
            description = (PLANNED_NOTE + " " + description).strip()
        rows, rules = [], []
        if prefix:
            rows.append([code(prefix), {True: "yes", False: "no", None: ""}[required], self.kind(schema, where), description])
        if flat.get("rules"):
            rules += self.rule_lines(flat["rules"], prefix, where, flat.get("required", []))
        children = flat
        child_prefix = prefix
        if "properties" not in flat and "items" in flat:
            children = self.flat(flat["items"], where + "/items")
            child_prefix = prefix + "[]"
            if children.get("rules"):
                rules += self.rule_lines(children["rules"], child_prefix, where + "/items", children.get("required", []))
        if "properties" in children or isinstance(children.get("additionalProperties"), dict):
            must = children.get("required", [])
            ruled_out = self.never_sent(children.get("rules", []))
            for name, member in (children.get("properties") or {}).items():
                if name in ruled_out:
                    continue
                own = member.get("description") if isinstance(member, dict) else None
                more_rows, more_rules = self.member_rows(member, "%s/properties/%s" % (where, name), (child_prefix + "." if child_prefix else "") + name, name in must, own)
                rows += more_rows
                rules += more_rules
            extra = children.get("additionalProperties")
            if isinstance(extra, dict):
                more_rows, more_rules = self.member_rows(extra, where + "/additionalProperties", (child_prefix + "." if child_prefix else "") + "(any other name)", False)
                rows += more_rows
                rules += more_rules
        return rows, rules

    def body(self, schema, where, sent_by_caller):
        """A request or answer body as text lines."""
        flat = self.flat(schema, where)
        lines = []
        choice = flat.get("oneOf")
        discriminator = flat.get("discriminator")
        if choice and discriminator:
            known(discriminator, {"propertyName", "mapping"}, where + "/discriminator")
            by_ref = {ref: value for value, ref in (discriminator.get("mapping") or {}).items()}
            if flat.get("description"):
                lines += [flat["description"], ""]
            for number, alternative in enumerate(choice):
                value = by_ref.get(alternative.get("$ref"))
                if value is None:
                    stop("%s: alternative %d has no entry in the discriminator mapping" % (where, number))
                lines += ["**%s = %s**" % (code(discriminator["propertyName"]), code(value)), ""]
                lines += self.body(alternative, "%s/oneOf/%d" % (where, number), sent_by_caller)
            return lines
        if flat.get("description"):
            lines += [flat["description"], ""]
        rows, rules = self.member_rows(schema, where)
        if not rows:
            lines += ["Type: %s." % self.kind(schema, where), ""]
        lines += table(["Member", "Required", "Type and limits", "Meaning"], rows)
        closed = flat.get("additionalProperties") is False
        if rules:
            lines += ["Rules:", ""] + rules + [""]
        if closed:
            lines += ["No other member is accepted." if sent_by_caller else "No other member is sent.", ""]
        return lines

    # ---- operations

    def operations(self):
        out = []
        for path, item in (self.spec.get("paths") or {}).items():
            known(item, PATH_ITEM_KEYS, "path " + path)
            for method in item:
                if method in METHODS:
                    operation = item[method]
                    known(operation, OPERATION_KEYS, "%s %s" % (method.upper(), path))
                    for needed in ("operationId", "summary", "responses", "x-required-capabilities", "x-retry"):
                        if needed not in operation:
                            stop("%s %s has no %s" % (method.upper(), path, needed))
                    out.append((path, method, item, operation))
        return out

    def op_link(self, operation, text=None):
        return "[%s](%s#%s)" % (text or operation["summary"], self.link_prefix, anchor("op", operation["operationId"]))

    def parameters(self, item, operation):
        merged = {}
        for source in (item.get("parameters") or [], operation.get("parameters") or []):
            for parameter in source:
                parameter = self.follow(parameter)
                known(parameter, PARAMETER_KEYS, "parameter " + str(parameter.get("name")))
                merged[(parameter["in"], parameter["name"])] = parameter
        return list(merged.values())

    def capability_text(self, capabilities, where):
        """(who may call, access to the patient) as text."""
        known(capabilities, CAPABILITY_KEYS, where + " x-required-capabilities")
        parts = []
        if capabilities.get("allOf"):
            parts.append(words([code(c) for c in capabilities["allOf"]], "and") + ".")
        if capabilities.get("anyOf"):
            parts.append(words([code(c) for c in capabilities["anyOf"]], "or") + ".")
        if capabilities.get("byAction"):
            parts.append("By action: " + "; ".join("%s needs %s" % (code(action), words([code(c) for c in needed], "and")) for action, needed in capabilities["byAction"].items()) + ".")
        for condition in capabilities.get("conditional", []):
            known(condition, CONDITION_KEYS, where + " x-required-capabilities/conditional")
            needs = []
            if condition.get("allOf"):
                needs.append(words([code(c) for c in condition["allOf"]], "and"))
            if condition.get("anyOf"):
                needs.append(words([code(c) for c in condition["anyOf"]], "or"))
            text = "When %s: %s" % (condition["when"], " and ".join(needs))
            if "assignedToPoint" in condition:
                text += "; assignment to the consultation point: %s" % condition["assignedToPoint"]
            parts.append(text + ".")
        if capabilities.get("description"):
            parts.append(capabilities["description"])
        if not parts:
            stop(where + " names no permission")
        return " ".join(parts), capabilities.get("patientAccess", "")

    def problem_codes(self, response, where):
        """The problem codes of a refusal answer, or None when the answer is not a problem."""
        media = (response.get("content") or {}).get("application/json")
        if not media or "schema" not in media:
            return None
        schema = media["schema"]
        parts = schema.get("allOf") if isinstance(schema, dict) else None
        if not parts or not any(self.schema_name(p) == "Problem" for p in parts):
            return None
        flat = self.flat(schema, where)
        code_schema = self.flat(flat["properties"]["code"], where + "/code")
        status_schema = self.flat(flat["properties"]["status"], where + "/status")
        if "enum" not in code_schema or "const" not in status_schema:
            stop("%s: a problem answer must fix its status and list its codes" % where)
        return status_schema["const"], code_schema["enum"]

    def responses(self, path, method, operation):
        out = []
        for status, response in operation["responses"].items():
            response = self.follow(response)
            where = "%s %s -> %s" % (method.upper(), path, status)
            known(response, RESPONSE_KEYS, where)
            for content_type, media in (response.get("content") or {}).items():
                if content_type != "application/json":
                    stop("%s documents %s; this tool prints application/json only" % (where, content_type))
                known(media, MEDIA_KEYS, where + " content")
            out.append((status, response, where))
        return out

    def curl(self, path, method, item, operation, body=None):
        url = path
        for parameter in self.parameters(item, operation):
            if parameter["in"] == "path":
                url = url.replace("{%s}" % parameter["name"], "$" + env_name(parameter["name"]))
        query = []
        for parameter in self.parameters(item, operation):
            if parameter["in"] == "query" and parameter.get("required"):
                schema = self.flat(parameter.get("schema") or {}, "parameter " + parameter["name"])
                value = schema["enum"][0] if schema.get("enum") else "$" + env_name(parameter["name"])
                query.append("%s=%s" % (parameter["name"], value))
        if "{" in url:
            stop("%s %s: a path parameter is not declared" % (method.upper(), path))
        lines = ['curl -sS -X %s "$MEDICURIA_API%s%s"' % (method.upper(), url, "?" + "&".join(query) if query else ""),
                 '-H "Authorization: Bearer $MEDICURIA_TOKEN"', '-H "Accept: application/json"']
        if body is not None:
            lines.append('-H "Content-Type: application/json"')
            lines.append("-d '%s'" % json.dumps(body, ensure_ascii=False, separators=(",", ":")).replace("'", "'\\''"))
        return " \\\n  ".join(lines)

    def operation_section(self, path, method, item, operation):
        op_id = operation["operationId"]
        where = "%s %s" % (method.upper(), path)
        lines = ['<a id="%s"></a>' % anchor("op", op_id), "", "### %s `%s`" % (method.upper(), path), "",
                 "**%s.** Operation name: `%s`." % (operation["summary"].rstrip("."), op_id), ""]
        if operation.get("x-status"):
            lines += [PLANNED_NOTE, ""]
        if operation.get("description"):
            lines += [operation["description"], ""]

        who, access = self.capability_text(operation["x-required-capabilities"], where)
        lines += ["#### Who may call it", "", "Permission: " + who, ""]
        if access:
            lines += ["Access to the patient: " + access, ""]

        parameters = self.parameters(item, operation)
        rows = []
        for parameter in parameters:
            description = parameter.get("description", "")
            if parameter.get("x-status"):
                description = (PLANNED_NOTE + " " + description).strip()
            rows.append([code(parameter["name"]), parameter["in"], "yes" if parameter.get("required") else "no",
                         self.kind(parameter.get("schema") or {}, "parameter " + parameter["name"]), description])
        request = self.follow(operation["requestBody"]) if "requestBody" in operation else None
        lines += ["#### Request", ""]
        lines += table(["Parameter", "Where", "Required", "Type and limits", "Meaning"], rows)
        request_media = None
        if request is None:
            lines += ["This operation takes no body.", ""]
        else:
            known(request, {"required", "content", "description"}, where + " requestBody")
            request_media = (request.get("content") or {}).get("application/json")
            if request_media is None or set(request["content"]) != {"application/json"}:
                stop(where + ": the request body must be documented as application/json only")
            known(request_media, MEDIA_KEYS, where + " requestBody content")
            lines += ["Body (JSON, %s):" % ("required" if request.get("required") else "optional"), ""]
            lines += self.body(request_media["schema"], where + " request", True)

        transitions = operation.get("x-state-transitions") or []
        if transitions:
            lines += ["#### What it changes", ""]
            lines += table(["What", "Action", "From", "To", "Condition"], self.transition_rows(transitions, where, with_resource=True))

        answers, refusals, success_examples = [], [], []
        for status, response, here in self.responses(path, method, operation):
            problem = self.problem_codes(response, here)
            media = (response.get("content") or {}).get("application/json")
            description = response.get("description", "")
            if response.get("x-status"):
                description = (PLANNED_NOTE + " " + description).strip()
            if problem is not None:
                if str(problem[0]) != str(status):
                    stop("%s: the problem status %s differs from the documented status" % (here, problem[0]))
                refusals.append([status, ", ".join(code(c) for c in problem[1]), description])
                continue
            answers += ["**HTTP %s.** %s" % (status, description), ""]
            headers = [name for name, header in (response.get("headers") or {}).items() if self.follow(header).get("required")]
            if media is None:
                answers += ["No body.", ""]
            else:
                answers += self.body(media["schema"], here, False)
                for name, example in (media.get("examples") or {}).items():
                    known(example, EXAMPLE_KEYS, here + " example " + name)
                    success_examples.append((status, name, example))
            if headers:
                answers += ["Headers always sent: %s." % ", ".join(code(h) for h in headers), ""]
        lines += ["#### Answers", ""] + answers
        lines += ["#### Refusals", "", "The body of a refusal is always `{\"status\": <HTTP status>, \"code\": \"<code>\"}`.", ""]
        lines += table(["HTTP status", "Code", "Meaning"], refusals)
        refusal = item.get("x-method-not-allowed")
        if refusal:
            known(refusal, NOT_ALLOWED_KEYS, "path %s x-method-not-allowed" % path)
            text = "%s On this path the answer is HTTP %s with code %s." % (refusal.get("description", "Any other method."), refusal["status"], code(refusal["code"]))
            if refusal.get("methodsOutsideThisContract"):
                text += " The service also accepts %s on this path; that use is not part of this contract." % words([code(m) for m in refusal["methodsOutsideThisContract"]], "and")
            lines += [text, ""]

        retry = operation["x-retry"]
        known(retry, RETRY_KEYS, where + " x-retry")
        lines += ["#### After a lost reply", "", "Retry rule: %s. %s" % (code(retry["strategy"]), retry["afterLostReply"]), ""]

        lines += ["#### Examples", ""]
        request_examples = (request_media or {}).get("examples") or {}
        if request_examples:
            for name, example in request_examples.items():
                known(example, EXAMPLE_KEYS, where + " request example " + name)
                lines += ['<a id="%s"></a>' % anchor("ex", op_id, "request", name), "",
                          "**Request `%s`.** %s." % (name, example.get("summary", name).rstrip(".")), "",
                          "<!-- example: request %s %s -->" % (op_id, name), "```sh", self.curl(path, method, item, operation, example["value"]), "```", ""]
        elif request is not None:
            stop(where + ": the request body has no example; every documented body needs one")
        else:
            lines += ['<a id="%s"></a>' % anchor("ex", op_id, "call"), "", "**Request.**", "",
                      "<!-- example: call %s -->" % op_id, "```sh", self.curl(path, method, item, operation), "```", ""]
        if not success_examples:
            stop(where + ": no success answer has an example; every operation needs one")
        for status, name, example in success_examples:
            lines += ['<a id="%s"></a>' % anchor("ex", op_id, "response", status, name), "",
                      "**Expected answer `%s`, HTTP %s.** %s." % (name, status, example.get("summary", name).rstrip(".")), "",
                      "<!-- example: response %s %s %s -->" % (op_id, status, name), "```json",
                      json.dumps(example["value"], indent=2, ensure_ascii=False), "```", ""]
        return lines

    def transition_rows(self, transitions, where, with_resource):
        rows = []
        for transition in transitions:
            known(transition, TRANSITION_KEYS, where + " x-state-transitions")
            row = [transition["resource"]] if with_resource else []
            row += [code(transition["action"]) if transition.get("action") else "", ", ".join(transition["from"]), transition["to"], transition.get("condition", "")]
            rows.append(row)
        return rows

    # ---- whole-contract tables (used by the page and by the front page)

    def permissions_table(self):
        rows = []
        for path, method, item, operation in self.operations():
            who, access = self.capability_text(operation["x-required-capabilities"], "%s %s" % (method.upper(), path))
            rows.append([self.op_link(operation, "%s %s" % (method.upper(), path)), who, access])
        return table(["Operation", "Permission checked by the service", "Access to the patient"], rows)

    def retry_table(self):
        rows = []
        for path, method, item, operation in self.operations():
            retry = operation["x-retry"]
            known(retry, RETRY_KEYS, "%s %s x-retry" % (method.upper(), path))
            rows.append([self.op_link(operation, "%s %s" % (method.upper(), path)), code(retry["strategy"]), retry["afterLostReply"]])
        return table(["Operation", "Retry rule", "After a lost reply"], rows)

    def states_block(self):
        lines = []
        for name in STATE_SCHEMAS:
            if name not in self.schemas:
                stop("the contract has no schema %s; correct STATE_SCHEMAS in this tool" % name)
            flat = self.flat(self.schemas[name], "#/components/schemas/" + name)
            values = flat.get("enum")
            if not flat.get("description"):
                stop("schema %s is listed in STATE_SCHEMAS but has no description" % name)
            lines += ["**%s**%s. %s" % (name, ": " + ", ".join(code(v) for v in values) if values else "", flat["description"]), ""]
        by_resource = {}
        for path, method, item, operation in self.operations():
            for transition in operation.get("x-state-transitions") or []:
                known(transition, TRANSITION_KEYS, "%s %s x-state-transitions" % (method.upper(), path))
                by_resource.setdefault(transition["resource"], []).append((operation, transition))
        for resource, entries in by_resource.items():
            lines += ["Changes to: **%s**" % resource, ""]
            rows = [[self.op_link(operation, operation["operationId"]), code(t["action"]) if t.get("action") else "", ", ".join(t["from"]), t["to"], t.get("condition", "")] for operation, t in entries]
            lines += table(["Operation", "Action", "From", "To", "Condition"], rows)
        return lines

    def all_codes(self):
        """{code: {status: [operation, ...]}} for every problem code of the contract, the 405 answers included."""
        found = {}
        for path, method, item, operation in self.operations():
            for status, response, here in self.responses(path, method, operation):
                problem = self.problem_codes(response, here)
                if problem:
                    for one in problem[1]:
                        found.setdefault(one, {}).setdefault(str(status), []).append(operation)
            refusal = item.get("x-method-not-allowed")
            if refusal:
                found.setdefault(refusal["code"], {}).setdefault(str(refusal["status"]), []).append(operation)
        return found

    def error_shape_block(self):
        if "Problem" not in self.schemas:
            stop("the contract has no schema Problem")
        lines = self.body({"$ref": "#/components/schemas/Problem"}, "#/components/schemas/Problem", False)
        codes = self.all_codes()
        lines += ["Codes in use in this contract (%d): %s. The [index of codes](%s#%s) lists where each one is answered." % (
            len(codes), ", ".join(code(c) for c in sorted(codes)), self.link_prefix, "index-of-refusal-codes"), ""]
        return lines

    # ---- the page

    def page(self, contract_path):
        spec = self.spec
        info = spec["info"]
        lines = ["# %s: API reference" % info["title"], "",
                 "<!-- GENERATED FILE. Do not edit. Source: %s. Tool: python tools/render_api_reference.py -->" % contract_path, "",
                 "This page is generated from the contract [`%s`](../../%s) (contract version %s, OpenAPI %s). Do not edit it by hand: change the contract, then run `python tools/render_api_reference.py`. `python tools/render_api_reference.py --check` fails when this page and the contract differ." % (
                     contract_path, contract_path, info["version"], spec["openapi"]), "",
                 "The front page is [README.md](README.md). How to try the calls on the test stack, and what is not possible today, is in [SANDBOX.md](SANDBOX.md).", ""]
        if info.get("summary"):
            lines += [info["summary"], ""]
        if info.get("description"):
            lines += [info["description"], ""]

        lines += ["## Address and sign-in", ""]
        for server in spec.get("servers") or []:
            url = server["url"]
            defaults = url
            for name, variable in (server.get("variables") or {}).items():
                defaults = defaults.replace("{%s}" % name, str(variable.get("default", "")))
            lines += ["- Address: `%s`. %s With the contract's placeholder values this reads `%s`." % (url, server.get("description", ""), defaults)]
        for name, scheme in ((spec.get("components") or {}).get("securitySchemes") or {}).items():
            lines += ["- Sign-in (`%s`): HTTP `%s` token. %s" % (name, scheme.get("scheme", scheme.get("type")), scheme.get("description", ""))]
        lines += ["", "The examples on this page read three kinds of shell variable. Set them before you run a command:", "",
                  "- `MEDICURIA_API`: the address above, without a trailing slash.",
                  "- `MEDICURIA_TOKEN`: the access token of the signed-in staff member.",
                  "- One variable per path parameter, for example `PATIENT_ID` for `{patientId}`.", "",
                  "The examples are written for a POSIX shell (Linux, macOS, Git Bash). The identifiers and values in them are the contract's own examples: they are invented and belong to no patient.", ""]

        operations = self.operations()
        lines += ["## Operations", ""]
        lines += table(["Operation", "What it does", "Group"], [[self.op_link(o, "%s %s" % (m.upper(), p)), o["summary"], ", ".join(o.get("tags", []))] for p, m, i, o in operations])
        lines += ["## Permissions at a glance", ""] + self.permissions_table()
        lines += ["## Retry rules at a glance", ""] + self.retry_table()

        tags = [t["name"] for t in spec.get("tags") or []]
        descriptions = {t["name"]: t.get("description", "") for t in spec.get("tags") or []}
        for path, method, item, operation in operations:
            for tag in operation.get("tags") or ["Other"]:
                if tag not in tags:
                    tags.append(tag)
        for tag in tags:
            mine = [entry for entry in operations if (entry[3].get("tags") or ["Other"])[0] == tag]
            if not mine:
                continue
            lines += ["## %s" % tag, ""]
            if descriptions.get(tag):
                lines += [descriptions[tag], ""]
            for path, method, item, operation in mine:
                lines += self.operation_section(path, method, item, operation)

        lines += ["## State changes", ""] + self.states_block()

        lines += ["## Named value types", "", "A type named in a table above is described here once.", ""]
        described = {}
        while self.named_used - set(described):
            for name in sorted(self.named_used - set(described)):
                schema = self.schemas[name]
                where = "#/components/schemas/" + name
                inner = self.schema_name(schema)
                # printing the type may name another type, which the loop then describes too
                kind = "same as " + self.kind({"$ref": schema["$ref"]}, where) if inner else self.kind({k: v for k, v in schema.items() if k != "description"}, where)
                described[name] = (kind, self.flat(schema, where).get("description", "") if not inner else schema.get("description", ""))
        for name in sorted(described):
            kind, description = described[name]
            lines += ['<a id="%s"></a>' % anchor("type", name), "", ("**%s**: %s. %s" % (name, kind, description)).rstrip(), ""]

        lines += ['<a id="index-of-refusal-codes"></a>', "", "## Index of refusal codes", "",
                  "Every code a refusal can carry, with the HTTP status and the operations that can answer it. The meaning of a code in one operation is in that operation's table of refusals. A 405 row names the operations whose path answers it when the path is called with another method.", ""]
        rows = []
        codes = self.all_codes()
        for one in sorted(codes):
            for status in sorted(codes[one]):
                rows.append([code(one), status, ", ".join(self.op_link(o, o["operationId"]) for o in codes[one][status])])
        lines += table(["Code", "HTTP status", "Answered by"], rows)

        if spec.get("x-status-values"):
            lines += ["## Marks", ""]
            for value, meaning in spec["x-status-values"].items():
                lines += ["- `x-status: %s`: %s" % (value, meaning)]
            lines += [""]
        if spec.get("x-changelog"):
            lines += ["## Changes by version", ""]
            for entry in spec["x-changelog"]:
                lines += ["### Version %s" % entry["version"], ""]
                if entry.get("summary"):
                    lines += [entry["summary"], ""]
                for heading, items in entry.items():
                    if heading in ("version", "summary"):
                        continue
                    if not isinstance(items, list):
                        stop("x-changelog %s: %s is not a list" % (entry["version"], heading))
                    lines += ["%s:" % heading, ""] + ["- " + item for item in items] + [""]
        return "\n".join(lines).rstrip("\n") + "\n"


# ---- the list of every contract file

def contract_facts(path):
    """(OpenAPI version, contract version) of a contract file, read without a YAML library."""
    text = path.read_text(encoding="utf-8")
    if path.suffix == ".json":
        doc = json.loads(text)
        return str(doc.get("openapi", "")), str((doc.get("info") or {}).get("version", ""))
    openapi = re.search(r"^openapi:\s*[\"']?([^\"'\s#]+)", text, re.M)
    info = re.search(r"^info:[ \t]*\r?\n((?:[ \t]+.*\r?\n|[ \t]*\r?\n)+)", text, re.M)
    version = re.search(r"^[ \t]+version:\s*[\"']?([^\"'\r\n#]+)", info.group(1), re.M) if info else None
    return openapi.group(1) if openapi else "", version.group(1).strip() if version else ""


def contracts_block():
    # *.overrides.yaml are hand-written layers a generator lays over its contract (tools/gen_programmes_openapi.py), not contracts
    files = sorted(p for p in CONTRACT_DIR.iterdir() if p.suffix in (".json", ".yaml", ".yml") and not p.name.endswith(".overrides.yaml"))
    if CONTRACT not in files:
        stop("%s is missing" % CONTRACT)
    rows, counts = [], {}
    for path in files:
        if path == CONTRACT:
            continue
        openapi, version = contract_facts(path)
        if not openapi:
            stop("%s names no OpenAPI version" % path.name)
        counts[openapi] = counts.get(openapi, 0) + 1
        rows.append(["[`%s`](../../contracts/openapi/%s)" % (path.name, path.name), openapi, version or "(none)"])
    summary = words(["%d written as OpenAPI %s" % (counts[v], v) for v in sorted(counts, reverse=True)], "and")
    return ["%d other contract files are in `contracts/openapi`: %s." % (len(rows), summary), ""] + table(["File", "OpenAPI", "Contract version"], rows)


def front_blocks(spec):
    reference = Reference(spec, link_prefix=PAGE_NAME)
    info = spec["info"]
    return {
        "contract": ["Contract file: [`contracts/openapi/%s`](../../contracts/openapi/%s). Contract version %s, OpenAPI %s, %d operations. Reference page: [%s](%s)." % (
            CONTRACT.name, CONTRACT.name, info["version"], spec["openapi"], len(reference.operations()), PAGE_NAME, PAGE_NAME), ""],
        "contracts": contracts_block(),
        "permissions": reference.permissions_table(),
        "states": reference.states_block(),
        "retry": reference.retry_table(),
        "error-shape": reference.error_shape_block(),
    }


BLOCK = re.compile(r"(<!-- BEGIN GENERATED: ([a-z-]+) -->\n)(.*?)(<!-- END GENERATED: \2 -->)", re.S)


def refresh_front(text, blocks):
    """The front page with its generated blocks replaced. Every block must be present exactly once."""
    seen = []

    def replace(match):
        name = match.group(2)
        if name not in blocks:
            stop("docs/api/README.md has a generated block named %s, which this tool does not produce" % name)
        seen.append(name)
        return match.group(1) + "\n".join(blocks[name]).rstrip("\n") + "\n" + match.group(4)

    out = BLOCK.sub(replace, text)
    missing = sorted(set(blocks) - set(seen))
    repeated = sorted({name for name in seen if seen.count(name) > 1})
    if missing or repeated:
        stop("docs/api/README.md must hold each generated block exactly once (missing: %s; repeated: %s)" % (missing or "none", repeated or "none"))
    return out


def load_contract():
    spec = json.loads(CONTRACT.read_text(encoding="utf-8"))
    if not str(spec.get("openapi", "")).startswith("3.1"):
        stop("the contract is not OpenAPI 3.1 (openapi: %r)" % spec.get("openapi"))
    return spec


def render_page(spec):
    return Reference(spec).page(CONTRACT.relative_to(ROOT).as_posix())


def read(path):
    return path.read_text(encoding="utf-8").replace("\r\n", "\n")


def main(argv=None):
    parser = argparse.ArgumentParser(description="Render the triage-to-consultation API reference from its contract.")
    parser.add_argument("--check", action="store_true", help="write nothing; fail when a committed page differs from what the contracts render")
    args = parser.parse_args(argv)
    spec = load_contract()
    page = render_page(spec)
    if not FRONT.exists():
        stop("docs/api/README.md does not exist; it is written by hand and holds the generated blocks")
    front_before = read(FRONT)
    front = refresh_front(front_before, front_blocks(spec))
    stale = []
    if not PAGE.exists() or read(PAGE) != page:
        stale.append(PAGE)
    if front != front_before:
        stale.append(FRONT)
    if args.check:
        for path in stale:
            print("STALE: %s does not match the contracts. Run: python tools/render_api_reference.py" % path.relative_to(ROOT).as_posix())
        if not stale:
            print("current: %s and the generated blocks of %s match the contracts (contract version %s)" % (
                PAGE.relative_to(ROOT).as_posix(), FRONT.relative_to(ROOT).as_posix(), spec["info"]["version"]))
        return 1 if stale else 0
    for path, text in ((PAGE, page), (FRONT, front)):
        if path in stale:
            path.parent.mkdir(parents=True, exist_ok=True)
            with open(path, "w", encoding="utf-8", newline="\n") as handle:
                handle.write(text)
            print("written: " + path.relative_to(ROOT).as_posix())
    if not stale:
        print("nothing to write: the pages already match the contracts")
    return 0


if __name__ == "__main__":
    sys.exit(main())
