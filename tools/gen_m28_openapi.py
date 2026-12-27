"""Generates contracts/openapi/medicuria-m28-analytics-v1.yaml from the Spring controller and the service request records.

Routes, path/query parameters, request bodies (record components) and the required permission (first Perm.* check in the
service method) are all read from source, so the contract cannot silently drift. Run: python tools/gen_m28_openapi.py
"""
import re
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "services/analytics-core/src/main/java/org/medicuria/analytics"
api = (SRC / "Api.java").read_text(encoding="utf-8")
services = {n: (SRC / f"{n}.java").read_text(encoding="utf-8") for n in ("IngestService", "MetricService", "ReportService", "FacilitySettings", "SettingHistory", "ProgrammeIndicatorService", "StatReportService")}
perm_src = (SRC / "domain/Domain.java").read_text(encoding="utf-8")

PERM_CONST = dict(re.findall(r'\b([A-Z_]+)="(m28:[a-z_]+)"', perm_src))
JAVA_SCALAR = {"String": {"type": "string"}, "UUID": {"type": "string", "format": "uuid"}, "LocalDate": {"type": "string", "format": "date"},
               "Instant": {"type": "string", "format": "date-time"}, "int": {"type": "integer"}, "long": {"type": "integer"}, "Long": {"type": "integer"}, "boolean": {"type": "boolean"}, "Boolean": {"type": "boolean"}, "Integer": {"type": "integer"}, "Object": {}}


def schema_of(t: str):
    t = t.strip()
    m = re.fullmatch(r"List<(.+)>", t)
    if m:
        return {"type": "array", "items": schema_of(m.group(1))}
    if t.startswith("Map<"):
        return {"type": "object", "additionalProperties": True}
    if t in JAVA_SCALAR:
        return dict(JAVA_SCALAR[t])
    return {"$ref": f"#/components/schemas/{t}"}


def split_components(s: str):
    out, depth, cur = [], 0, ""
    for ch in s:
        if ch == "<":
            depth += 1
        elif ch == ">":
            depth -= 1
        if ch == "," and depth == 0:
            out.append(cur)
            cur = ""
        else:
            cur += ch
    if cur.strip():
        out.append(cur)
    return out


schemas = {}
for body in services.values():
    for name, comps in re.findall(r"public record (\w+)\(([^()]*)\)\s*\{", body, re.S):
        props, required = {}, []
        for c in split_components(comps):
            t, n = c.strip().rsplit(" ", 1)
            props[n] = schema_of(t)
            if t.strip() in ("int", "long", "boolean"):
                required.append(n)
        schemas[name] = {"type": "object", "additionalProperties": False, "properties": props, **({"required": required} if required else {})}

# duplicated record names across services (Decision, Transition) are structurally identical; keep one
perm_by_method = {}
for sname, body in services.items():
    for m in re.finditer(r"public (?:Reply|Map<String,Object>|List<Map<String,Object>>) (\w+)\(([^)]*)\)\{\s*a\.require\(Perm\.([A-Z_]+)\);", body):
        perm_by_method[(sname, m.group(1))] = PERM_CONST[m.group(3)]
FIELD_TO_SERVICE = {"ingest": "IngestService", "metrics": "MetricService", "reports": "ReportService", "settings": "FacilitySettings", "settingHistory": "SettingHistory", "programmes": "ProgrammeIndicatorService", "stats": "StatReportService"}
method_source = {
    (service, match.group(1)): match.group(2)
    for service, source in services.items()
    for match in re.finditer(
        r"^ public (?:Reply|Map<String,Object>|List<Map<String,Object>>) (\w+)\([^)]*\)\{\n(.*?)^ }",
        source,
        re.M | re.S,
    )
}


paths = {}
op_ids = set()
for m in re.finditer(r'@(Get|Post)Mapping\("([^"]+)"\)\s*public ResponseEntity<(.*?)> (\w+)\((.*?)\)\{(?:return|\s*return)\s*(?:ok|out)\((\w+)\.(\w+)\(', api, re.S):
    verb, path, ret, op, params, field, method = m.groups()
    service_method = (FIELD_TO_SERVICE[field], method)
    perm = perm_by_method.get(service_method)
    implementation = method_source[service_method]
    alternatives = []
    if not perm:
        # The permission can depend on what is recorded (for example the subject of an output); list every one the method can require.
        alternatives = list(dict.fromkeys(PERM_CONST[c] for c in re.findall(r"a\.require\(Perm\.([A-Z_]+)\)", implementation) if c in PERM_CONST))
        perm = alternatives[0] if alternatives else None
    parameters, body_ref = [], None
    for pm in re.finditer(r'@PathVariable (\w+) (\w+)', params):
        parameters.append({"name": pm.group(2), "in": "path", "required": True, "schema": schema_of(pm.group(1))})
    for qm in re.finditer(r'@RequestParam(?:\(([^)]*)\))?\s*(?:@DateTimeFormat\([^)]*\))?\s*(\w+) (\w+)', params):
        opts, typ, name = qm.groups()
        opts = opts or ""
        sch = schema_of(typ)
        if "defaultValue" in opts:
            dv = re.search(r'defaultValue="([^"]*)"', opts).group(1)
            sch["default"] = int(dv) if dv.isdigit() else (dv == "true" if dv in ("true", "false") else dv)
        if name == "page":
            sch["minimum"] = 0
        if name in ("size", "limit"):
            maximum = re.search(rf"\b{name}>(\d+)", implementation)
            if not maximum:
                # A bound may be a named constant of the service, for example size>MAX_CONTENT_PAGE.
                const = re.search(rf"\b(?:{name}|size)>([A-Z][A-Z0-9_]+)", implementation)
                if const:
                    maximum = re.search(rf"\b{const.group(1)}=(\d+)", services[service_method[0]])
            if not maximum:
                sys.exit(f"missing runtime bound for {op}.{name}")
            sch.update(minimum=1, maximum=int(maximum.group(1)))
        required = "required=false" not in opts and "defaultValue" not in opts
        parameters.append({"name": name, "in": "query", "required": required, "schema": sch})
    if verb == "Post":
        parameters.insert(0, {"$ref": "#/components/parameters/IdempotencyKey"})
    if "X-Feed-Credential" in params:
        parameters.append({"name": "X-Feed-Credential", "in": "header", "required": True, "schema": {"type": "string", "maxLength": 100},
                           "description": "Credential issued for this source by POST /sources/{id}/credentials. It lasts at most one hour and ends when the source is suspended."})
    rb = re.search(r"@RequestBody ([\w.]+) \w+", params)
    if rb:
        body_ref = rb.group(1).split(".")[-1]
        if body_ref not in schemas:
            sys.exit(f"unknown request record {body_ref} for {op}")
    desc = (("Requires one of " + ", ".join(f"`{x}`" for x in alternatives) + ", depending on the request.") if len(alternatives) > 1
            else f"Requires `{perm}`." if perm else "Requires a read permission checked in the service.")
    if op == "metricCompute":
        desc += " Returns a deterministic publicationDigest and audits the previous publication digest."
    operation = {"operationId": op, "summary": re.sub(r"([a-z])([A-Z])", r"\1 \2", op).capitalize(), "description": desc, "parameters": parameters,
                 "x-permission": perm,
                 "responses": {"401": {"$ref": "#/components/responses/Unauthorized"}, "403": {"$ref": "#/components/responses/Forbidden"}}}
    if not parameters:
        del operation["parameters"]
    if verb == "Post":
        success = set(re.findall(r"return new Reply\((2\d\d),", implementation))
        if success == {"200", "202"}:  # done at once, or waiting for a second person
            operation["responses"]["202"] = {"$ref": "#/components/responses/QueuedResult"}
            success.discard("202")
        if len(success) != 1:
            sys.exit(f"expected one successful response code for {op}: {sorted(success)}")
        code = success.pop()
        operation["responses"][code] = {"$ref": "#/components/responses/" + ("QueuedResult" if code == "202" else "Result")}
        operation["responses"]["409"] = {"$ref": "#/components/responses/Conflict"}
    else:
        operation["responses"]["200"] = {"$ref": "#/components/responses/" + ("ListResult" if ret.startswith("List<") else "Result")}
    operation["responses"].update({
        "400": {"$ref": "#/components/responses/Malformed"},
        "404": {"$ref": "#/components/responses/NotFound"},
        "422": {"$ref": "#/components/responses/Invalid"},
        "503": {"$ref": "#/components/responses/Unavailable"},
    })
    if body_ref:
        operation["requestBody"] = {"required": True, "content": {"application/json": {"schema": {"$ref": f"#/components/schemas/{body_ref}"}}}}
    if op in op_ids:
        sys.exit(f"duplicate operationId {op}")
    op_ids.add(op)
    paths.setdefault("/" + path.lstrip("/"), {})[verb.lower()] = operation

perms = sorted(set(PERM_CONST.values()))
doc = {
    "openapi": "3.1.0",
    "info": {
        "title": "Medicuria M28 Hospital Operations and Business Intelligence API", "version": "1.0.0",
        "description": (
            "Generated by tools/gen_m28_openapi.py from services/analytics-core. Engineering contract; NOT clinical, statistical or financial validation. "
            "SCOPE: cell and facility come only from the verified claims medicuria_cell / medicuria_facility; PostgreSQL forced row-level security repeats the check. "
            "A hospital cell can never read another cell's data. Inside one cell, a holder of m28:cell_aggregate_read may read published aggregates only (never events or facts), "
            "and only when at least the contributing-facility minimum of the approved suppression policy (default 3 until a policy is approved) contribute; a single facility's value is never revealed. "
            "PROVENANCE: metrics come from independently verified sources through idempotent, version-ordered ingestion; invalid events are quarantined with reasons. "
            "Every value carries the metric version, source watermark and a stale flag. Unknown is never zero: results are OK, INCOMPLETE (unknown inputs counted), SUPPRESSED (group smaller than the larger of the metric's minimum cell and the approved suppression policy floor, "
            "with complementary suppression) or NO_DATA, and suppressed or empty rows carry no numbers (enforced by a database CHECK). Amounts are exact decimals and are never summed across currencies. "
            "REPORTS AND EXPORTS: reports are approved definitions that read stored, disclosure-controlled values only; runs snapshot published values and approved metric versions at enqueue time and process asynchronously. "
            "Financial metric values are returned as exact decimal strings. Currency-tagged sums use the Java runtime's ISO 4217 minor units. Invalid currency codes or amounts with excess precision are excluded and counted as unknown. Only UTF-8 CSV with a byte-order mark is implemented (PDF and XLSX are refused with unsupported_format, never faked). An export needs independent approval, carries a provenance watermark and SHA-256, expires, is purged at expiry, "
            "and every download is audited. CSV cells that could be read as spreadsheet formulas are neutralised. "
            "IDEMPOTENCY: every POST needs Idempotency-Key. Export download replays revalidate access, expiry and checksum. Transitions carry expectedVersion (mismatch is 409 stale_version)."),
    },
    "servers": [{"url": "/api/v1/analytics"}], "security": [{"oidc": []}],
    "paths": paths,
    "components": {
        "securitySchemes": {"oidc": {"type": "openIdConnect", "openIdConnectUrl": "https://idp.invalid/.well-known/openid-configuration",
                                     "description": "Placeholder; issuer configured per hospital cell. Claims medicuria_cell, medicuria_facility, medicuria_permissions, medicuria_grant_expires."}},
        "parameters": {"IdempotencyKey": {"name": "Idempotency-Key", "in": "header", "required": True, "schema": {"type": "string", "format": "uuid"}}},
        "responses": {
            "Result": {"description": "Resource, page or result object (see operation description)", "content": {"application/json": {"schema": {"type": "object", "additionalProperties": True}}}},
            "ListResult": {"description": "Result list", "content": {"application/json": {"schema": {"type": "array", "items": {"type": "object", "additionalProperties": True}}}}},
            "QueuedResult": {"description": "Report run queued with its published inputs fixed at request time", "content": {"application/json": {"schema": {"type": "object", "additionalProperties": True}}}},
            "Malformed": {"description": "Malformed request or unsupported request fields", "content": {"application/json": {"schema": {"$ref": "#/components/schemas/Error"}}}},
            "Unavailable": {"description": "Database unavailable or database runtime role denied", "content": {"application/json": {"schema": {"$ref": "#/components/schemas/Error"}}}},
            "Unauthorized": {"description": "identity_denied or grant_expired", "content": {"application/json": {"schema": {"$ref": "#/components/schemas/Error"}}}},
            "Forbidden": {"description": "permission_denied, grant_denied or an independence rule (*_must_be_independent), or feed_credential_denied", "content": {"application/json": {"schema": {"$ref": "#/components/schemas/Error"}}}},
            "NotFound": {"description": "Absent or outside the caller's cell/facility", "content": {"application/json": {"schema": {"$ref": "#/components/schemas/Error"}}}},
            "Conflict": {"description": "stale_version, idempotency_collision, invalid_transition, source_not_verified, metric_not_approved, report_not_approved, export_not_ready, export_expired, evidence_mismatch, still_invalid, retry_limit, duplicate_record", "content": {"application/json": {"schema": {"$ref": "#/components/schemas/Error"}}}},
            "Invalid": {"description": "Semantic validation failure, or report_empty for a report without a single figure", "content": {"application/json": {"schema": {"$ref": "#/components/schemas/Error"}}}},
        },
        "schemas": {"Error": {"type": "object", "required": ["error", "details"], "properties": {"error": {"type": "string"}, "details": {"type": "array", "items": {"type": "string"}}}}, **schemas},
    },
    "x-permissions": {"vocabulary": perms, "checker": sorted(PERM_CONST[c] for c in ("SOURCE_VERIFY", "METRIC_APPROVE", "POLICY_APPROVE", "REPORT_APPROVE", "EXPORT_APPROVE"))},
}
out = ROOT / "contracts/openapi/medicuria-m28-analytics-v1.yaml"
out.write_text(yaml.safe_dump(doc, sort_keys=False, allow_unicode=True, width=140), encoding="utf-8", newline=chr(10))
print(f"wrote {out.relative_to(ROOT)}: {sum(len(v) for v in paths.values())} operations, {len(schemas)} request schemas, {len(perms)} permissions")
