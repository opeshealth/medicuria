"""Generates contracts/openapi/medicuria-m13-pharmacy-v1.json from the Spring mappings and request records of services/pharmacy-core (GATED BUILD, Issue #71).

Routes come from Api.java and closed request bodies from the Java records it binds, so the contract cannot silently drift. tests/test_m13_pharmacy_contract.py compares a fresh generation.
Run: python tools/gen_m13_openapi.py
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
JAVA = ROOT / "services/pharmacy-core/src/main/java/org/medicuria/pharmacy"
OUT = ROOT / "contracts/openapi/medicuria-m13-pharmacy-v1.json"
BASE = "/api/v1/pharmacy"
MAPPING = re.compile(r'@(Get|Post|Put)Mapping\("([^"]+)"\)\s*\n\s*public ResponseEntity<[^\n]*?> (\w+)\(([^\n]*)\)\{')
BODY = re.compile(r"@RequestBody (?:\w+\.)?(\w+) b")
RECORD = re.compile(r"record (\w+)\(([^)]*)\)")


def records():
    found = {}
    for name in ("ConfigService", "StockService", "DispenseService", "ExceptionService", "CountsCounsellingService", "ReportsService"):
        for match in RECORD.finditer((JAVA / (name + ".java")).read_text(encoding="utf-8")):
            found[(name, match.group(1))] = match.group(2)
    return found


def split_fields(text):
    parts, depth, cur = [], 0, ""
    for ch in text:
        depth += ch == "<"
        depth -= ch == ">"
        if ch == "," and depth == 0:
            parts.append(cur)
            cur = ""
        else:
            cur += ch
    if cur.strip():
        parts.append(cur)
    return [p.strip().rsplit(" ", 1) for p in parts]


def schema_type(java):
    if java == "UUID":
        return {"type": ["string", "null"], "format": "uuid"}
    if java == "boolean":
        return {"type": "boolean"}
    if java == "long":
        return {"type": "integer", "format": "int64"}
    if java.startswith("List<"):
        return {"type": "array", "items": {"type": "string"}}
    if java.startswith("Map<"):
        return {"type": "object"}
    return {"type": "string"}


def routes():
    source = (JAVA / "Api.java").read_text(encoding="utf-8")
    return [(m.group(1).lower(), m.group(2), m.group(3), m.group(4)) for m in MAPPING.finditer(source)]


def build():
    known = records()
    paths = {}
    for verb, path, method, params in routes():
        op = {"operationId": method, "security": [{"bearerAuth": []}],
              "x-gate": "503 module_not_authorized unless MEDICURIA_M13_ENABLED and MEDICURIA_M13_AUTHORIZATION_REF are both set",
              "parameters": [{"name": n, "in": "path", "required": True, "schema": {"type": "string"}} for n in re.findall(r"\{(\w+)\}", path)],
              "responses": {"200": {"description": "OK"}, "401": {"description": "identity_denied"}, "403": {"description": "permission_denied"},
                            "503": {"description": "module_not_authorized"}}}
        if verb != "get":
            op["parameters"].append({"name": "Idempotency-Key", "in": "header", "required": True, "schema": {"type": "string", "format": "uuid"}})
            op["responses"]["409"] = {"description": "business refusal, stable code"}
        if method in ("configList", "configPropose"):
            for prm in op["parameters"]:
                if prm["name"] == "kind":
                    prm["description"] = ("Governed configuration kind: PRODUCT_CONTROL, MOVEMENT_REASONS, RECIPIENT_CHECKS, PREPARATION_CHECKS, "
                                          "RELEASE_TIMING, COUNT_REASONS, STATISTICS or DISPENSING (keys PARTIAL_REASON_REQUIRED {\"required\":boolean} "
                                          "and PARTIAL_REASONS {\"codes\":[...]}; defaults apply until a version is approved).")
        if method == "resolve":
            op["description"] = ("A different authorized worker confirms the local outcome. For a locally resolved stop, "
                                 "the same route retries peer confirmation without repeating reconciliation or dispensing.")
            op["responses"]["200"]["content"] = {"application/json": {"schema": {"type": "object",
                "required": ["exceptionId", "dispenseId", "status"], "properties": {
                    "exceptionId": {"type": "string", "format": "uuid"}, "dispenseId": {"type": "string", "format": "uuid"},
                    "status": {"const": "RESOLVED"}, "m08StopResolved": {"type": "boolean"},
                    "stopConfirmationStatus": {"enum": ["PENDING", "CONFIRMED"]}}}}}
        if method == "exceptionList":
            op["description"] = "Resolved stop exceptions expose stopConfirmationStatus as PENDING or CONFIRMED."
        if method == "sweep":
            op["description"] = ("Escalate governed timers and retry at most five locally reconciled stops in this scope. "
                                 "Return stopConfirmationsAttempted and stopConfirmationsConfirmed.")
        if method == "queue":
            op["responses"]["200"]["description"] = "OK: ACTIVE orders with their latest dispense, hold, question and review state, plus the queue flags"
            op["responses"]["200"]["content"] = {"application/json": {"schema": {"type": "array", "items": {
                "type": "object", "additionalProperties": True, "properties": {
                    "allergyState": {"type": "string", "enum": ["HAS_ALLERGIES", "NO_KNOWN_ALLERGIES", "NOT_ASSESSED", "UNKNOWN"],
                                     "description": "from the clinical allergy record (GET /api/v1/clinical/patients/{id}/allergies, acting user's exchanged token); UNKNOWN when not configured, refused or failed: never read as no allergy"},
                    "allergyOnRecord": {"type": ["boolean", "null"],
                                        "description": "true for HAS_ALLERGIES, false for NO_KNOWN_ALLERGIES, null otherwise (drawn chip Has allergy)"},
                    "counsellingRequired": {"type": "boolean",
                                            "description": "the patient has counselling WAITING at the pharmacy (drawn chip Counselling)"}}}}}}
        if method == "lastSweep":
            op["description"] = ("Read-only: when the exceptions sweep last ran in this facility, from the audit chain (EXCEPTION_SWEEP/RUN). "
                                 "ran=false when it never ran; otherwise lastRunAt, ranBy, configured, opened and escalated.")
        body = BODY.search(params)
        if body:
            type_prefix = re.search(r"@RequestBody (\w+)\.", params).group(1)
            fields = split_fields(known[(type_prefix, body.group(1))])
            op["requestBody"] = {"required": True, "content": {"application/json": {"schema": {
                "type": "object", "additionalProperties": False,
                "required": [n for _, n in fields], "properties": {n: schema_type(t) for t, n in fields}}}}}
        paths.setdefault(BASE + path, {})[verb] = op
    return {"openapi": "3.1.0",
            "info": {"title": "Medicuria M13 pharmacy dispensing and medication inventory (GATED BUILD - DO NOT ENABLE until Issue #71 sign-off)", "version": "1.0.0"},
            "components": {"securitySchemes": {"bearerAuth": {"type": "http", "scheme": "bearer", "bearerFormat": "JWT"}}},
            "paths": paths}


if __name__ == "__main__":
    OUT.write_text(json.dumps(build(), indent=1, sort_keys=True) + "\n", encoding="utf-8", newline="\n")
    print("wrote", OUT.relative_to(ROOT))
