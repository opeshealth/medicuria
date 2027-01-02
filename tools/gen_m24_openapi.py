"""Generates contracts/openapi/medicuria-m24-hr-v1.yaml from the Spring controller and the service request records.

Routes, path/query parameters, request bodies (record components) and the required permission (first Perm.* check in the
service method) are all read from source, so the contract cannot silently drift. Run: python tools/gen_m24_openapi.py
"""
import difflib
import re
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "services/hr-payroll-core/src/main/java/org/medicuria/hr"
api = (SRC / "Api.java").read_text(encoding="utf-8")
services = {n: (SRC / f"{n}.java").read_text(encoding="utf-8") for n in ("StaffService", "TimeService", "PayrollService", "FacilitySettings", "ProfileService", "VisitorService", "StaffRecordService", "PayRegisters", "PayRegisterService", "CardService", "PayCatalogService", "SelfRequestService", "PayAttachmentService", "MyDocumentsService")}
perm_src = (SRC / "domain/Domain.java").read_text(encoding="utf-8")

PERM_CONST = dict(re.findall(r'\b([A-Z_]+)="((?:m24|staff):[a-z_]+)"', perm_src))
JAVA_SCALAR = {"String": {"type": "string"}, "UUID": {"type": "string", "format": "uuid"}, "LocalDate": {"type": "string", "format": "date"},
               "Instant": {"type": "string", "format": "date-time"}, "int": {"type": "integer"}, "Integer": {"type": "integer"}, "long": {"type": "integer"}, "Long": {"type": "integer"}, "boolean": {"type": "boolean"}, "Boolean": {"type": "boolean"},
               "LocalTime": {"type": "string", "format": "time"}, "byte[]": {"type": "string", "contentEncoding": "base64"}, "Object": {}}


def schema_of(t: str):
    t = t.strip()
    if t.startswith("java.time."):
        t = t[len("java.time."):]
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
# Records whose fields differ from the record of the same name in another service: the contract names them apart.
RECORD_NAMES = {("PayrollService", "Decision"): "RunDecision", ("PayrollService", "StopRequest"): "AllowanceStopRequest"}
for service, body in services.items():
    # A record may have a body (a shorter constructor); its fields are the same either way.
    for name, comps in re.findall(r"public record (\w+)\(([^{}]*?)\)\s*\{", body):
        name = RECORD_NAMES.get((service, name), name)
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
# Service methods whose permission depends on the request (a ternary or a shared private helper): the first one named is the
# x-permission; x-permission-by lists the rule. Read from the source by hand; the test checks every one is in the vocabulary.
PERM_OVERRIDES = {
    ("StaffService", "decideStep"): (PERM_CONST["STAFF_APPROVE"], {"CONTRACT_END": PERM_CONST["CONTRACT_APPROVE"], "other kinds": PERM_CONST["STAFF_APPROVE"]}),
    ("StaffService", "checklistStep"): (PERM_CONST["STAFF_MANAGE"], {"other actions": PERM_CONST["STAFF_MANAGE"]}),
    ("PayCatalogService", "decideAllowanceType"): (PERM_CONST["RULES_APPROVE"], None),
    ("PayCatalogService", "decideOvertimeRate"): (PERM_CONST["RULES_APPROVE"], None),
    # V1538: these also open for the head or assistant of the roster's own department, so the check is no longer the first line of the method
    **{("TimeService", _m): (PERM_CONST["ROSTER_MANAGE"], None) for _m in ("createRoster", "revise", "addShift", "copyLastWeek", "removeShift", "submit")},
    **{("TimeService", _m): (PERM_CONST["ROSTER_READ"], None) for _m in ("check", "getRoster", "listRosters", "listSwaps")},
    # The kind exposures alone also opens for the job the hospital chose (exposure_report_reader)
    ("StaffRecordService", "list"): (PERM_CONST["STAFF_READ"], None),
    ("TimeService", "listLeave"): (PERM_CONST["LEAVE_READ"], None),
    ("TimeService", "balances"): (PERM_CONST["LEAVE_READ"], None),
    ("TimeService", "endLeave"): (PERM_CONST["LEAVE_DECIDE"], None),
    ("TimeService", "review"): (PERM_CONST["DEPARTMENT_HEAD_MANAGE"], None),
    # The checker's right, or the reading right alone (hospital director).
    ("TimeService", "listAttendance"): (PERM_CONST["ATTENDANCE_REVIEW"], {"reading only": PERM_CONST["ATTENDANCE_READ"], "review": PERM_CONST["ATTENDANCE_REVIEW"]}),
    ("TimeService", "decideSwap"): (PERM_CONST["ROSTER_REVIEW"], None),
    # Who decides is a setting of the hospital (DecisionRules); the right named here is the one of the shipped setting.
    ("TimeService", "decideLeave"): (PERM_CONST["LEAVE_DECIDE"], None),
    ("StaffService", "decideHeadcount"): (PERM_CONST["RECRUITMENT_DECIDE"], None),
    ("StaffRecordService", "step"): (PERM_CONST["STAFF_APPROVE"], None),
}
# Any one of several rights opens the route: x-permission is the list, and the sentence says it. Actor.requireHrSettings in Domain.java is the
# rule of the two changes; the check below stops the generator when that rule names other rights than the list here.
_HR_SETTINGS = [PERM_CONST[c] for c in ("SETTINGS_MANAGE", "RULES_MANAGE", "RULES_APPROVE", "STAFF_APPROVE", "DEPARTMENT_HEAD_MANAGE", "STAFF_MANAGE")]
_HR_SETTINGS_WORDS = ("Human Resources, the hospital director or the hospital administrator: any one of `m24:settings_manage`, `m24:rules_manage`, `m24:rules_approve`, "
                      "`m24:staff_approve`, `m24:department_head_manage`, or `m24:staff_manage` together with `m24:leave_request` and `m24:roster_manage`. "
                      "A person never approves a change they proposed.")
_named = {PERM_CONST[c] for c in re.findall(r"has\(Perm\.([A-Z_]+)\)", re.search(r"boolean managesHrSettings\(\)\{(.*?)\}", perm_src, re.S).group(1))}
if _named != {*_HR_SETTINGS, PERM_CONST["LEAVE_REQUEST"], PERM_CONST["ROSTER_MANAGE"]}:
    sys.exit("the rights of managesHrSettings changed: update _HR_SETTINGS and its words")
_TEMPLATE_WORDS = "The shift templates are a hospital setting. Requires `m24:roster_manage` or `m24:settings_manage`."
_STAFF_KEEPER_WORDS = ("Whoever keeps or approves staff files: `m24:staff_manage` or `m24:staff_approve` (Human Resources, the hospital director, the administrator who "
                       "prepares staff records). Never the caller's own file (`editor_must_be_independent`); only what changed is written, the staff record's "
                       "`expectedVersion` or the profile's is checked (`409 stale_version`), and the change is audited in the same transaction.")
ANY_OF = {
    ("TimeService", "createTemplate"): ([PERM_CONST["ROSTER_MANAGE"], PERM_CONST["SETTINGS_MANAGE"]], _TEMPLATE_WORDS),
    ("TimeService", "setTemplateRetired"): ([PERM_CONST["ROSTER_MANAGE"], PERM_CONST["SETTINGS_MANAGE"]], _TEMPLATE_WORDS),
    ("TimeService", "templates"): ([PERM_CONST["ROSTER_READ"], PERM_CONST["SETTINGS_MANAGE"]], "Requires `m24:roster_read` or `m24:settings_manage`, or to be head or assistant of a department."),
    ("PayrollService", "listRuleSets"): ([PERM_CONST[c] for c in ("PAYROLL_READ", "RULES_MANAGE", "RULES_APPROVE", "SETTINGS_MANAGE")],
                                         "Requires `m24:payroll_read`, `m24:rules_manage`, `m24:rules_approve` or `m24:settings_manage`."),
    ("FacilitySettings", "view"): ([PERM_CONST["ROSTER_READ"], PERM_CONST["SETTINGS_MANAGE"]], "Requires `m24:roster_read` or `m24:settings_manage`."),
    ("SettingHistory", "list"): ([PERM_CONST["ROSTER_READ"], PERM_CONST["SETTINGS_MANAGE"]], "Who changed which setting, from which value to which, and why; newest first. "
                                 "Requires `m24:roster_read` or `m24:settings_manage`."),
    ("FacilitySettings", "change"): (_HR_SETTINGS, _HR_SETTINGS_WORDS),
    # Owner, 28 December 2026: Human Resources, the hospital director and the administrator who prepares staff records edit a staff file.
    **{_k: ([PERM_CONST["STAFF_MANAGE"], PERM_CONST["STAFF_APPROVE"]], _STAFF_KEEPER_WORDS) for _k in
       (("StaffService", "editDetails"), ("StaffService", "setHireDate"), ("ProfileService", "saveStaffProfile"), ("ProfileService", "addStaffCredential"))},
    ("FacilitySettings", "decide"): (_HR_SETTINGS, _HR_SETTINGS_WORDS),
    ("StaffService", "decideChange"): ([PERM_CONST["STAFF_APPROVE"], PERM_CONST["SETTINGS_MANAGE"], PERM_CONST["EXPOSURE_TREAT"]],
                                     "The job is told by `m24:staff_approve` (director, HR manager), `m24:settings_manage` (administrator) or `m24:exposure_treat` (medical director); a stand-in needs none."),
}
for _k, (_p, _) in PERM_OVERRIDES.items():
    perm_by_method.setdefault(_k, _p)
FIELD_TO_SERVICE = {"staff": "StaffService", "time": "TimeService", "payroll": "PayrollService", "settings": "FacilitySettings", "settingHistory": "SettingHistory", "profile": "ProfileService", "visitors": "VisitorService", "records": "StaffRecordService", "registers": "PayRegisters", "payRegisters": "PayRegisterService", "cards": "CardService", "payCatalog": "PayCatalogService", "myDocuments": "MyDocumentsService"}

paths = {}
op_ids = set()
for m in re.finditer(r'@(Get|Post)Mapping\("([^"]+)"\)\s*public ResponseEntity<(.*?)> (\w+)\((.*?)\)\{(?:return|\s*return)\s*(?:ok|out)\((\w+)\.(\w+)\(', api, re.S):
    verb, path, ret, op, params, field, method = m.groups()
    perm = perm_by_method.get((FIELD_TO_SERVICE[field], method))
    parameters, body_ref = [], None
    for pm in re.finditer(r'@PathVariable (\w+) (\w+)', params):
        parameters.append({"name": pm.group(2), "in": "path", "required": True, "schema": schema_of(pm.group(1))})
    for qm in re.finditer(r'@RequestParam\(([^)]*)\)(?:@DateTimeFormat\([^)]*\))?\s*(\w+) (\w+)', params):
        opts, typ, name = qm.groups()
        sch = schema_of(typ)
        if "defaultValue" in opts:
            sch["default"] = int(re.search(r'defaultValue="(\d+)"', opts).group(1))
        if name == "size":
            sch.update(minimum=1, maximum=100)
        parameters.append({"name": name, "in": "query", "required": False, "schema": sch})
    if verb == "Post":
        parameters.insert(0, {"$ref": "#/components/parameters/IdempotencyKey"})
    rb = re.search(r"@RequestBody ([\w.]+) \w+", params)
    if rb:
        body_ref = rb.group(1).split(".")[-1]
        # notPaidHere is read only at the approval of a run (PayrollService.decide); the other payroll decisions take the common three fields.
        if op == "runDecision":
            body_ref = RECORD_NAMES[("PayrollService", "Decision")]
        if op == "allowanceStop":
            body_ref = RECORD_NAMES[("PayrollService", "StopRequest")]
        if body_ref not in schemas:
            sys.exit(f"unknown request record {body_ref} for {op}")
    desc = f"Requires `{perm}`." if perm else "Requires a read permission checked in the service."
    if (FIELD_TO_SERVICE[field], method) in ANY_OF:
        perm, desc = ANY_OF[(FIELD_TO_SERVICE[field], method)]
        perm = list(perm)
    operation = {"operationId": op, "summary": re.sub(r"([a-z])([A-Z])", r"\1 \2", op).capitalize(), "description": desc, "parameters": parameters,
                 "x-permission": perm,
                 "responses": {"401": {"$ref": "#/components/responses/Unauthorized"}, "403": {"$ref": "#/components/responses/Forbidden"}}}
    if not parameters:
        del operation["parameters"]
    if verb == "Post":
        operation["responses"].update({"200": {"$ref": "#/components/responses/Result"}, "201": {"$ref": "#/components/responses/Result"},
                                       "404": {"$ref": "#/components/responses/NotFound"}, "409": {"$ref": "#/components/responses/Conflict"}, "422": {"$ref": "#/components/responses/Invalid"}})
    else:
        operation["responses"].update({"200": {"$ref": "#/components/responses/Result"}, "404": {"$ref": "#/components/responses/NotFound"}, "422": {"$ref": "#/components/responses/Invalid"}})
    if op == "gateAccess":
        operation["description"] = "Returns only this authenticated worker's self, attendant and workday grants."
    if op in {"gateIntent", "gatePunch"}:
        operation.pop("x-permission")
        operation["x-permission-by-scan"] = {"GATE": PERM_CONST["SELF_GATE_SCAN"], "BADGE": PERM_CONST["GATE_RECORD"]}
        operation["description"] = (
            "A GATE QR selects the employee linked to the verified subject. A BADGE QR selects an active badge and "
            "requires a gate attendant. Gate punch requires the corresponding signed on-site proof. "
            "Use the same Idempotency-Key from intent through punch and every retry."
        )
    if op in {"staffRecords", "staffRecordCreate", "staffRecordStep"}:
        # V530: occupational-health kinds (medical, exposures, dosimetry) also need confidential read and are never on an unfiltered list
        operation["description"] += (" Kinds medical, exposures and dosimetry are occupational-health records: they also require "
                                     f"`{PERM_CONST['CONFIDENTIAL_READ']}` and are left out of a list that names no kind.")
    if body_ref:
        operation["requestBody"] = {"required": True, "content": {"application/json": {"schema": {"$ref": f"#/components/schemas/{body_ref}"}}}}
    if op in op_ids:
        sys.exit(f"duplicate operationId {op}")
    op_ids.add(op)
    override = PERM_OVERRIDES.get((FIELD_TO_SERVICE[field], method))
    if override and override[1]:
        operation["x-permission-by"] = override[1]
        operation["description"] = "Requires " + ", ".join(f"`{v}` ({k})" for k, v in override[1].items()) + "."
    paths.setdefault("/" + path.lstrip("/"), {})[verb.lower()] = operation

schemas["RunDecision"]["properties"]["notPaidHere"]["description"] = "The approver has no staff file and confirms that no line of the run is their own pay; written in the audit."
schemas["AllowanceStopRequest"]["required"] = ["expectedVersion", "from", "reason"]
schemas["AllowanceStopRequest"]["properties"]["reason"].update(minLength=1, maxLength=300)
schemas["AdjustmentRequest"]["properties"]["allowanceTypeId"].update(type=["string", "null"], description="Only for kind ALLOWANCE.")
schemas["AdjustmentRequest"]["properties"]["repeatUntil"].update(type=["string", "null"], description="Only for kind ALLOWANCE: paid each month until this day, which is after the end of the period.")
schemas["AllowanceTypeRequest"]["properties"]["cnpsCounted"].update(type=["boolean", "null"], description="Counts for the CNPS base; absent means true.")
for name in ("GateRequest", "GatePunch"):
    schemas[name]["required"] = list(schemas[name]["properties"])
    schemas[name]["properties"]["scan"]["pattern"] = r"^Medicuria:(GATE|BADGE):1:[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$"
    schemas[name]["properties"]["direction"]["enum"] = ["IN", "OUT"]
schemas["GatePunch"]["properties"]["proof"]["maxLength"] = 220

def gate_response(path, verb, fields):
    properties = {key: schema_of(value) for key, value in fields.items()}
    operation = paths[path][verb]
    operation["responses"]["200"] = {"description": "Confirmed result", "content": {"application/json": {"schema": {
        "type": "object", "required": list(properties), "properties": properties}}}}
    operation["responses"].pop("201", None)

gate_response("/gate/access", "get", {"self": "boolean", "attendant": "boolean", "workday": "boolean"})
gate_response("/gate/intent", "post", {"origin": "String", "challenge": "String"})
gate_response("/gate/punch", "post", {"commandId": "UUID", "staffNumber": "String", "visitId": "UUID",
                                      "direction": "String", "at": "Instant", "gate": "String"})
# Optional: the staff ID is there only for somebody who scans for themselves and has one.
_punch = paths["/gate/punch"]["post"]["responses"]["200"]["content"]["application/json"]["schema"]["properties"]
_fields = list(_punch.items())
_punch.clear()
for _name, _shape in _fields:
    _punch[_name] = _shape
    if _name == "staffNumber":
        _punch["signInId"] = {"type": "string", "description": "The staff ID the person signs in with. Only for somebody who scans for themselves and has one."}
gate_response("/staff/{id}/badge", "post", {"staffNumber": "String", "scan": "String", "revision": "long"})
badge = paths["/staff/{id}/badge"]["post"]
badge["description"] += " The badge code is returned once and stored only as a hash. A replay confirms the issue with a null `scan`; issue a replacement badge if the first reply was lost."
badge["responses"]["200"]["content"]["application/json"]["schema"]["properties"]["scan"]["type"] = ["string", "null"]
gate_response("/staff/{id}/badge/revoke", "post", {"status": "String", "revision": "long"})
# V736 staff card verification: the public read needs no sign-in; issue and mine return the signed QR token.
gate_response("/staff/{id}/card", "post", {"status": "String", "revision": "long", "token": "String"})
paths["/staff/{id}/card"]["post"]["description"] += (" Issues (or reissues, raising the revision so every earlier printed card stops verifying) the signed card token "
    "MCV1.<payload>.<signature> printed in the card's QR code. Not a credential; different from the gate badge. Nobody issues their own card (403 decider_must_be_independent). 503 card_signing_not_configured until the installation key is set.")
gate_response("/staff/{id}/card/revoke", "post", {"status": "String", "revision": "long"})
paths["/final-settlements"]["post"]["description"] += (" When the settlement owes end-of-service pay (dismissal at or beyond `severance_min_years`) and any governed "
    "severance tier (`severance_percent_years_1_5`, `severance_percent_years_6_10`, `severance_percent_years_over_10`) has not been set by the hospital, "
    "it is refused with 409 `setting_not_approved` naming the missing keys. Only debts whose money was really handed over are taken back (`advancesOwed`); "
    "advances and loans approved but not handed over are named in `advancesNotPaidOut` and not taken.")
paths["/advances/{id}/pay-out"]["post"]["description"] += (" Refused with 409 `advance_person_left` when the person has left or their final settlement is "
    "entered, checked or approved: nothing would take the money back.")
paths["/me/card"]["get"]["description"] += " The signed-in person's own card: `status` NOT_ISSUED, ACTIVE or REVOKED, and the `token` to print when ACTIVE."
_verify = paths["/public/card-verification"]["get"]
_verify["security"] = []
_verify.pop("x-permission", None)
_verify["parameters"] = [{"name": "token", "in": "query", "required": True, "schema": {"type": "string", "maxLength": 200}}]
_verify["description"] = ("Public, no sign-in: checks a printed staff card's QR token. `valid` is true only when the signature matches this installation, "
    "the card revision is current and not revoked, and the employment is ACTIVE. When the card is current the answer shows only what the card itself shows: "
    "`staffNumber`, `name`, `jobTitle`, `department`, `issuedAt`, `employmentCurrent`. Any other case answers `{valid:false}` without a reason. "
    "503 card_signing_not_configured until the installation key is set.")
_verify["responses"] = {"200": {"description": "Verification result", "content": {"application/json": {"schema": {"type": "object", "required": ["valid"], "properties": {
    "valid": {"type": "boolean"}, "employmentCurrent": {"type": "boolean"}, "staffNumber": {"type": "string"}, "name": {"type": "string"},
    "jobTitle": {"type": ["string", "null"]}, "department": {"type": ["string", "null"]}, "issuedAt": {"type": "string"}}}}}},
    "503": {"description": "card_signing_not_configured", "content": {"application/json": {"schema": {"$ref": "#/components/schemas/Error"}}}}}
# The directory keeps a person who left, marked `left`, so that names still stand on what they wrote and no list offers them for new work.
_dir = paths["/staff-directory"]["get"]
_dir["description"] = ("Requires a read permission checked in the service (`m24:staff_read`, or `staff:self_profile`). Each item holds `id`, `userRef`, "
    "`displayName`, `role`, `department`, `workPhone` and `left`. `left` is true for a person whose employment has ended: the item stays so that the name "
    "still stands on what the person wrote, and a list that offers people for new work (assignee, receiver, on duty) must leave it out. Nothing of a "
    "person who left is deleted.")
# The names of the staff for every signed-in member of staff: name and job title only, nothing else of the staff file.
_names = paths["/staff-names"]["get"]
_names["summary"] = "Names and jobs of the staff"
_names["description"] = ("Who did something, by name, for every signed-in member of staff (`staff:self_profile`, or `m24:staff_read`). Each item holds the account "
    "reference, the name and the job title only: no staff record number, department, telephone or any other part of the staff file. People without an account "
    "are left out, and a confidential staff record follows the same rule as in the staff directory.")
_names["responses"]["200"] = {"description": "The names of the staff with an account, by family name", "content": {"application/json": {"schema": {
    "type": "object", "required": ["items"], "properties": {"items": {"type": "array", "maxItems": 5000, "items": {
        "type": "object", "additionalProperties": False, "required": ["userRef", "displayName", "role"], "properties": {
            "userRef": {"type": "string", "format": "uuid"}, "displayName": {"type": "string"}, "role": {"type": "string", "description": "Job title"}}}}}}}}}
_LEAD_WRITE = ("The head of the department may do this for the own department without that permission; so may the assistant "
               "(setting `department_assistant_prepares_roster`, or while acting for an absent head). Any other department answers `403 permission_denied`.")
_LEAD_READ = "The head and the assistant of a department may read the own department without that permission; lists then contain only that department."
_PAY = "Another person's pay needs, besides `m24:payroll_read`, a payroll right (compensation, prepare, approve, instruct, confirm, reconcile, export or pay rules), an HR right or `m24:staff_private_read`: otherwise `403 permission_denied`."
_OWN_PAY = "With `m24:payroll_read` alone only the caller's own records are returned; another person's answers `404 not_found`."
_RECRUITS = ("Who decides recruitment is the setting `recruitment_approver`: DIRECTOR (default, `m24:recruitment_decide`), HR (`m24:staff_approve`) or EITHER; anybody else gets `403 permission_denied` with the detail `RECRUITMENT_APPROVER_<setting>`. "
             "Never the person who asked (`403 decider_must_be_independent`).")
READ_NOTES = {
    "organisation": "Each department carries `staffIdLetters`, the letters a new staff ID of the department starts with (setting `staff_id_department_letters`).",
    "shiftAuthority": ("`shifts` lists the published shifts, `withheld` the published shifts that give no authority. `notAllowedToWork` lists `{actor_id, reason}` for every "
                       "account whose person HR has stopped, with or without a shift - SUSPENDED, LEFT or LICENCE_EXPIRED (the last verified licence or registration ran "
                       "out and no renewal is waiting for a check). `absences` lists `{leave_id, actor_id, from_date, to_date}` for every approved leave that is not over, "
                       "whatever `horizonMinutes` (1 to 44640) asks for."),
    "staffList": "With `includeSex=true` each item carries `sex` (MALE, FEMALE, or null when it is not recorded) for `m24:staff_manage`, `m24:staff_approve` and `m24:staff_private_read`, and each such reading writes an audit record. "
                 "Otherwise `sex` is always null and `sexShown` of the page is false, so an empty value is never taken for \"not recorded\".",
    "staffGet": "`identity` (sex, birth date, nationality, identity card and `idDocumentType`, marital status) and the `reason` of a change are returned to the person, to `m24:staff_manage` or `m24:staff_approve`, and to `m24:staff_private_read`; "
                "`m24:staff_private_read` alone and `m24:staff_manage` alone read the identity card number with only its last three characters. Anybody else gets `identity` null and `privateShown` false. Each reading of another person's private part writes an audit record.",
    "changes": "`reason` is null unless the caller holds `m24:staff_manage`, `m24:staff_approve` or `m24:staff_private_read`.",
    "staffProfile": "Contacts, next of kin and credentials: `m24:staff_manage`, `m24:staff_approve` or `m24:staff_private_read`. Each reading of another person writes an audit record.",
    "balances": "`m24:staff_manage`, `m24:staff_approve` and `m24:staff_private_read` read it too. While the hire date is not known yet (`hireDateKnown` false) `balance` and `earned` are null: nothing is counted from it.",
    "staffHireDate": "The true `hireDate` with `known` true, or `known` false without a date when it is not known yet. Kept in the edit history and audited; never the caller's own file (`editor_must_be_independent`). "
                     "`409 effective_date_conflict` when it is later than the last employment change. Until it is known, paid leave is refused with `409 hire_date_to_confirm`.",
    "myLeave": "`balance` is null while the hire date is not known yet.",
    "staffCredentialAdd": "A licence, registration, certificate, qualification or speciality handed in at the office, entered for the person. It starts `PENDING` and "
                          "another person verifies it (`POST /credentials/{id}/decision`); an entry is never changed afterwards. `422 invalid_credential` names the fields.",
    "staffWork": "One person's work from `from` to `to` (both required, at most 45 days): published `shifts` (each with `arrivedAt`, `minutesLate` and `withoutClockRecord`), `attendance`, `absences`, `leave` and `totals` counted from exactly those rows. "
                 "Open to the person, to `m24:staff_manage`, `m24:staff_approve` or `m24:staff_private_read`; the head and the assistant of the person's department read shifts and leave only (`attendance`, `absences` and `accountRef` null). "
                 "Needs no linked sign-in account (`accountLinked`). Each reading of another person writes an audit record. `422 invalid_range` for a missing, reversed or longer period.",
    "myProfile": "`employment.hireDateKnown` false means the hire date is not known yet and `hireDate` must not be shown. `employment.departmentNameFr` is the French name the hospital gave the department, null when it gave none. `identity` is the caller's own birth date, nationality, identity card and marital status.",
    "staffRecords": "Personal kinds (note, attachment, documents, dependants, discipline, appraisals and the like) also need `m24:staff_manage`, `m24:staff_approve` or `m24:staff_private_read`: `403 permission_denied` when named, left out of a list that names no kind. "
                    "Pay kinds (promotions, premiums, bonuses, attachments and the like) need a payroll, HR or director right, or are the caller's own. Reading them writes an audit record. Each item carries `may`, the steps the reader can take on it now. The setting `hr_occupational_health_visible_to_hr` opens the occupational-health kinds to `m24:staff_manage` and `m24:staff_approve`. The kind exposures alone is also read by the job that the setting `exposure_report_reader` names: MEDICAL_DIRECTOR (default, `m24:exposure_treat`, which needs no `m24:staff_read` and opens no other kind), HR (`m24:staff_approve`) or EITHER.",
    "roster": _LEAD_WRITE, "shiftRemove": _LEAD_WRITE,
    "shift": _LEAD_WRITE + " A head or assistant plans only staff of the own department (`409 roster_conflict`, detail `STAFF_NOT_IN_DEPARTMENT`).",
    "rosterCopyWeek": _LEAD_WRITE,
    "rosterRevise": _LEAD_WRITE + " Starts from a PUBLISHED roster, or from a REJECTED one that was returned with a reason.",
    "rosterSubmit": _LEAD_WRITE + " Records `submittedBy`, `submittedAt` and `submittedAs` (HR, HEAD, ASSISTANT, ACTING_HEAD). `409 assistant_required` when `department_roster_needs_assistant` is on and the department has no active assistant.",
    "runDecision": "Nobody approves their own pay (never a setting): when the run pays the approver, that one line is held out (`heldStaffId`) and waits for another approver at `/runs/{id}/held-pay/approval`; the rest of the run is approved. Own pay is recognised through the staff file of the sign-in: an approver without one sends `notPaidHere` true when the run has `ownPayUnknown`, or gets `409 own_pay_unknown`. `403 decider_is_subject` only when several lines of the run belong to the approver.",
    "heldPayApproval": "Approves the one line held out because it is the pay of the person who approved the run. Refused for that person (`403 decider_is_subject`) and for the preparer or sender of the run (`403 approver_must_be_independent`). Until then the line is not in the payment file, is not instructed (`409 own_pay_waiting` when nothing else is left), is no payslip, and the run cannot be reconciled.",
    "rosterReview": "Who may decide is the setting `department_roster_approver`: DIRECTOR (default, holder of `m24:department_head_manage`), REVIEWER (`m24:roster_review`) or EITHER; anybody else gets `403 permission_denied` with the detail `ROSTER_APPROVER_<setting>`. "
                    "Never a person who opened, filled, changed or submitted the roster (`403 reviewer_must_be_independent`, repeated by the database). Returning it needs a note (`422 reason_required`).",
    "leaveDecision": "The leave of a head of department or assistant is decided by whom the setting `head_leave_approver` names: DIRECTOR (`m24:department_head_manage`), HR (`m24:leave_decide`) or EITHER (default); anybody else gets `403 permission_denied` with the detail `HEAD_LEAVE_APPROVER_<setting>`. "
                     "Other leave is decided by whom `staff_leave_approver` names: HEAD (default: the head of the person's department, or the assistant standing in; a holder of `m24:department_head_manage` where there is no head or the head is away; holders of `m24:leave_decide` always) or HR (`m24:leave_decide` only); the detail is then `STAFF_LEAVE_APPROVER_<setting>`. Nobody decides their own leave, whoever asked for it (`403 decider_is_subject`), nor a request they entered (`403 decider_must_be_independent`). The person and whoever asked get a message.",
    "leaveEnd": "Ends approved leave early (`lastDay`) or cancels it (no `lastDay`), with a reason, by whoever may decide that leave; never one's own (`403 decider_is_subject`). The days not taken come back and the earlier dates stay in the history. Refused for leave that is over (`409 invalid_transition`) and for unpaid leave already in a live payroll run (`409 run_already_live`). List items carry `canEnd` and `endReason`.",
    "headcountDecide": _RECRUITS + " The asker gets a message.",
    "establishment": "Each proposal carries `canDecide`, true when the reader can decide it now.",
    "myStaffRecordStep": "The person's own steps only: claim (missions), selfSend, ack and appeal (appraisals), reply and appeal (discipline), explain (absences), ack (assets). selfSend, reply and appeal need a `note` (1 to 300 characters), kept as lastNote. Except for the claim, whoever raised the record is refused (`403 decider_must_be_independent`).",
    "domainSteps": "Each item carries `canDecide`, true when the reader can decide it now.",
    "staffRecordStep": _RECRUITS + " This covers approve and reject of `vacancies` and `workforce-plan`, approve, freeze and thaw of `establishment`, and approve of `offers`. The finance check (`fin`) of a plan is also open to `m24:payroll_prepare`; every other step needs `m24:staff_approve`. The asker of these four kinds gets a message when it is approved or rejected.",
    "onDutyNow": "Counts each person once: an open clock-in, or an entry at the gate without an exit, in the last hours (setting `on_duty_window_hours`, 24 by default).",
    "rosterGet": _LEAD_READ + " Adds `createdByMe`, `preparedByMe` and `canApprove`. Each shift also carries `givenName`, `signInId` (the staff ID, or null) and `onLeave` (approved leave covers the hospital day on which the shift starts; the kind of leave is not told).",
    "rosters": _LEAD_READ, "swaps": _LEAD_READ + " With `staff:self_profile`, everybody may read the swaps of their own staff file by naming it in staffId.",
    "unitShifts": "Active staff only. State ON_LEAVE follows the hospital day on which the shift starts. `signInId` is the staff ID (or null), `staffNumber` the payroll number.",
    "deptNameFr": "Blank or null takes the name away. A closed or unknown department answers 404.",
    "leaves": _LEAD_READ + " Deciding a request still needs `m24:leave_decide`. With `staffId`, `m24:staff_manage`, `m24:staff_approve` or `m24:staff_private_read` reads that one person's leave. Each item carries `post` (HEAD, ASSISTANT or null) and `canDecide`, true when the reader can decide it now.", "templates": "The head and the assistant of any department may read it too.",
    "swapDecision": "Also open to whoever approves rosters, and, once the roster is PUBLISHED, to the head of its department or the assistant acting for the head (setting `department_head_decides_swaps`). Never the requester (`403 decider_must_be_independent`) or a person taking part in the swap (`403 decider_is_subject`).",
    "attDecision": "Nobody decides hours about themselves, whoever entered them (`403 decider_is_subject`), nor hours they entered (`403 reviewer_must_be_independent`).",
    "overtime": "Nobody authorises their own overtime (`403 decider_is_subject`).",
    "myWorkday": "Besides the caller's shifts and attendance, `onCall` lists who is on call that day (confirmed on-call duties of the facility, the caller's own department first): givenName, familyName, department, hours. No telephone number.",
    "rosterCheck": "Returns ok, problems, vacancies and cover (every day and shift below the department minimum, with day, templateCode, onDuty and minimum). " + _LEAD_READ,
    "contracts": "Contracts with end dates, newest end last. `expiringWithinDays` (0..3650) keeps ACTIVE contracts ending between today and today+N in the hospital time zone. `currency` and `baseAmount` appear only for `m24:comp_read`. No writes.",
    "credentials": "Licences, registrations, certificates, qualifications and specialities with expiry. `kind` is a comma-separated list of those kinds; `expiringWithinDays` (0..3650) keeps VERIFIED credentials expiring on or before today+N, already-expired included. No writes.",
    "badges": "Badge state per person (`status` ISSUED or REVOKED, `issuedAt`, `revokedAt` from the badge audit trail, `revision`). The badge code and its hash are never returned. No writes.",
    "accountLink": "Whether the staff record is linked to a sign-in account (`linked`) and the latest link request for its staff number. The account reference is never returned. No writes.",
    "rosterRevisions": "Rosters after their first revision (revision > 1) with reviewer and note. Cover between colleagues is `GET /roster-swaps`. No writes.",
    "attendanceImports": "Attendance device imports, one row per import command: `importedAt`, `importedBy`, `records`, `skipped`, `approved`, `disputed`, `fromDate`, `toDate`. Requires `m24:attendance_review` or `m24:attendance_capture`. Derived from the capture audit trail; no writes.",
    "allowanceStop": "Ends an approved repeating allowance: `from` is the first day it is no longer paid. Months already paid stay. Refused for one's own allowance (`decider_is_subject`). Other refusals: run_already_live, invalid_transition, reason_required, invalid_field (`from`). Answers the pay adjustment.",
    "overtimeWorked": "Refused for one's own shift (`decider_is_subject`).",
    "overtimePaid": "Refused for the person who authorised it (`approver_must_be_independent`) and for one's own shift (`decider_is_subject`).",
    "overtimeList": "Roster shifts flagged as overtime. `status` REQUESTED until a second person authorises it, then AUTHORIZED; `worked` is true once an APPROVED attendance record overlaps the shift. `overtimeWorkedAt` and `overtimePaidAt` are the steps overtime-worked and overtime-paid; `mayMarkWorked` and `mayMarkPaid` say whether the caller may take them now. No writes.",
}
# 27 December 2026: values that were fixed in the service and are hospital settings now.
READ_NOTES["changes"] = (READ_NOTES.get("changes", "") + " " + "Each item carries `canDecide` and `singlePersonAllowed`.").strip()
READ_NOTES["changeDecision"] = (READ_NOTES.get("changeDecision", "") + " " + "Who decides is the setting `staff_change_approvers`: one or more of DIRECTOR, HR, ADMINISTRATOR, MEDICAL_DIRECTOR (DIRECTOR,HR by default), or whoever stands in for the director; anybody else gets `403 permission_denied` with the detail `STAFF_CHANGE_APPROVERS`. Never the person the change is about (`403 decider_is_subject`), and not the one who asked (`403 approver_must_be_independent`) unless the setting of that kind was off when the change was asked for (`singlePersonAllowed`, stamped by the database): `start_work_second_person_required` (ACTIVATE, REHIRE), `transfer_second_person_required` or `suspension_second_person_required` (SUSPEND, REINSTATE). One person alone also needs a linked account on both staff files (`403 second_person_no_account`). A leaving has its own path.").strip()
READ_NOTES["contractDecision"] = (READ_NOTES.get("contractDecision", "") + " " + "Never the person the contract is about, and not the one who wrote it (`403 approver_must_be_independent`) unless the setting `contract_second_person_required` was off when the row was made (`singlePersonAllowed`, stamped by the database) and both staff files have a linked account (`403 second_person_no_account`).").strip()
_ALONE = "Not the one who made it (403) unless the setting `%s` was off when it was made; then `403 decider_is_subject` when it concerns the caller's own pay or file, and `403 second_person_no_account` when a staff file without a linked account leaves that open."
for _name, _key in {**dict.fromkeys(("headcountDecide", "domainStepDecide", "onboardingStep"), "people_second_person_required"),
                    **dict.fromkeys(("rosterReview", "attDecision"), "roster_second_person_required"),
                    **dict.fromkeys(("bankLayoutDecide", "payGradeDecide", "gradeAssignmentDecide", "allowanceTypeDecide", "overtimeRateDecide", "confirm"), "pay_second_person_required")}.items():
    READ_NOTES[_name] = (READ_NOTES.get(_name, "") + " " + _ALONE % _key).strip()
READ_NOTES["onboardingStep"] += " The step activate: who decides is the setting `staff_change_approvers`: one or more of DIRECTOR, HR, ADMINISTRATOR, MEDICAL_DIRECTOR (DIRECTOR,HR by default), or whoever stands in for the director; anybody else gets `403 permission_denied` with the detail `STAFF_CHANGE_APPROVERS`. Never for the own file (`403 decider_is_subject`)."
READ_NOTES["onboard"] = (READ_NOTES.get("onboard", "") + " " + "The hire date may be at most `staff_date_max_days_ahead` days ahead (setting, 366 by default).").strip()
READ_NOTES["template"] = (READ_NOTES.get("template", "") + " " + "The length must be within the settings `shift_min_minutes` and `shift_max_minutes` (30 and 960 by default).").strip()
READ_NOTES["roster"] = (READ_NOTES.get("roster", "") + " " + "At most `roster_max_days` days (setting, 63 by default).").strip()
READ_NOTES["myLeave"] = (READ_NOTES.get("myLeave", "") + " " + "`noticeDays` is the notice the hospital asks for before leave (setting `leave_notice_days`); a later request is not refused.").strip()
READ_NOTES["issueVisitorPass"] = (READ_NOTES.get("issueVisitorPass", "") + " " + "Validity at most `visitor_pass_max_hours`; the start at most `visitor_pass_max_hours_back` hours ago and `visitor_pass_max_days_ahead` days ahead (settings).").strip()
READ_NOTES["visitorPasses"] = (READ_NOTES.get("visitorPasses", "") + " " + "Answers items, maxHours, the longest validity of a pass in this hospital (setting visitor_pass_max_hours), and maxHoursBack, how many hours ago a pass may start (setting visitor_pass_max_hours_back).").strip()
READ_NOTES["declarationReturn"] = (READ_NOTES.get("declarationReturn", "") + " " + "With kind=CNPS the answer has rates: pensionEmployeeBp, pensionEmployerBp, familyEmployerBp, accidentEmployerBp (hundredths of a percent) and ceiling, all read from the approved rule set this run was calculated with, never from the settings; null when the rule set has no single percentage or no ceiling for it.").strip()
for _name in ("adjustments", "runs", "run", "paymentList", "payments", "reconciliation", "runPaymentMethods", "declarations", "declaration", "declarationReturn", "payJournal", "payrollReportSummary"):
    READ_NOTES[_name] = _PAY
for _name in ("advances", "advanceGet", "partMonthList", "partMonthGet", "settlements", "settlementGet"):
    READ_NOTES[_name] = _OWN_PAY
for _name in ("myWorkday", "myPayslips"):
    READ_NOTES[_name] = (READ_NOTES.get(_name, "") + " " + "`signInId` is the caller's staff ID (or null), `staffNumber` the payroll number.").strip()
for _name in ("run", "paymentList", "payments", "adjustments", "changes", "accountChanges", "contracts"):
    READ_NOTES[_name] = (READ_NOTES.get(_name, "") + " " + "Each person carries `signInId`, the staff ID they sign in with (null when there is none); `staffNumber` is the payroll number.").strip()
_OLD = "Rates of the old meaning are refused: `422 pay_rates_old_meaning`, `details` names the components."
_RUN = "A run carries `plannedPayDate` (date or null)"
_ADJ = "An adjustment carries allowanceTypeId, taxable, cnpsCounted, repeatUntil and repeatStoppedFrom (dates or null)"
for _name, _words in {
    "ruleSet": _OLD, "ruleDecision": "On approval: " + _OLD, "calculate": _OLD, "ruleSets": "`oldMeaning` is true for rates of the old meaning.",
    "adjustments": _ADJ + ".", "adjustment": _ADJ + "; the full row also has stoppedBy and stoppedAt.",
    "allowanceTypes": "Each type carries `cnpsCounted`.", "allowanceType": "It carries `cnpsCounted`.", "runs": _RUN + ".",
    "run": _RUN + " and `thirteenthMonthBase` (BASE, AVERAGE or null). An item of a line's breakdown has `taxable` and `cnps` only when they are false. "
           "Before approval `leftOut` (schema PayLeftOut) names the staff the run does not pay, with the approved grade and its amount."}.items():
    READ_NOTES[_name] = (READ_NOTES.get(_name, "") + " " + _words).strip()
paths["/departments/{id}/french-name"]["post"]["summary"] = "French name of a department"
for _path, _item in paths.items():
    for _op in _item.values():
        if _op["operationId"] in READ_NOTES:
            _op["description"] += " " + READ_NOTES[_op["operationId"]]
# Hand-written operations (routes outside Api.java, richer answers): same path and verb replaces the generated one.
_extra = yaml.safe_load((ROOT / "tools/gen_m24_openapi_extra.yaml").read_text(encoding="utf-8")) or {}
_extra_schemas = _extra.pop("schemas", {})
for _path, _item in _extra.items():
    paths.setdefault(_path, {}).update(_item)
_uuid, _nuuid, _ntext = {"type": "string", "format": "uuid"}, {"type": ["string", "null"], "format": "uuid"}, {"type": ["string", "null"]}
schemas["DepartmentPerson"] = {"type": ["object", "null"], "properties": {"id": dict(_uuid), "name": dict(_ntext)}}
schemas["DepartmentAssistantChange"] = {"type": "object", "properties": {
    "id": dict(_uuid), "departmentId": dict(_uuid), "assistantStaffId": dict(_uuid), "action": {"type": "string", "enum": ["APPOINT", "END"]}, "reason": dict(_ntext),
    "twoPerson": {"type": "boolean"}, "requestedOnly": {"type": "boolean"}, "status": {"type": "string", "enum": ["PROPOSED", "APPLIED", "REFUSED"]},
    "proposedBy": dict(_uuid), "proposedAt": {"type": "string", "format": "date-time"}, "decidedBy": dict(_nuuid), "decidedAt": {"type": ["string", "null"], "format": "date-time"},
    "decisionNote": dict(_ntext), "appliedAt": {"type": ["string", "null"], "format": "date-time"}, "version": {"type": "integer"}}}
schemas["DepartmentRoleResult"] = {"type": "object", "required": ["staffId", "version", "department", "role"], "properties": {
    "staffId": dict(_uuid), "version": {"type": "integer"},
    "department": {"type": "object", "properties": {"id": dict(_uuid), "status": {"type": "string", "enum": ["UNCHANGED", "CHANGED", "WAITING_APPROVAL"]}, "changeId": dict(_nuuid)}},
    "role": {"type": ["object", "null"], "properties": {"role": {"type": "string", "enum": ["HEAD", "ASSISTANT"]}, "status": {"type": "string", "enum": ["UNCHANGED", "APPLIED", "WAITING_APPROVAL"]},
        "changeId": dict(_nuuid), "takesEffect": {"type": "string", "enum": ["NOW", "ON_ACTIVATION", "ON_APPROVAL"]}, "replacesStaffId": dict(_nuuid)}}}}
_twice = set(_extra_schemas) & set(schemas)
assert not _twice, f"schemas written by hand and generated: {sorted(_twice)}"
schemas.update(_extra_schemas)
perms = sorted(set(PERM_CONST.values()))
doc = {
    "openapi": "3.1.0",
    "info": {
        "title": "Medicuria M24 Human Resources, Staffing and Payroll API", "version": "1.0.0",
        "description": (
            "Generated by tools/gen_m24_openapi.py from services/hr-payroll-core. Engineering contract; NOT legal or payroll-compliance sign-off.\n\n"
            "**Scope.** Cell and facility come only from the verified claims `medicuria_cell` / `medicuria_facility`; PostgreSQL forced row-level security repeats the check. "
            "Out-of-scope resources answer `404 not_found`. Records classified CONFIDENTIAL are invisible unless the token carries `m24:confidential_read` (enforced by a restrictive RLS policy). "
            "P03 remains the identity and grant authority: `user_ref` is an opaque reference and HR records cannot grant any privilege.\n\n"
            "**Money.** All amounts are decimal strings; no floating point is accepted or produced. Country/employer rules (rates, brackets, caps, rounding) are approved DATA versioned per country and employer; "
            "the service contains no statutory rates. Compensation is returned only to holders of `m24:comp_read` / `m24:payroll_read`; amounts never appear in audit or outbox events. "
            "Bank details are never stored: only an opaque vault token and a mask.\n\n"
            "**Controls.** Every maker-checker rule is enforced per record (the checker may not be the maker) and by database constraints. Approved runs lock their period; a run has a fixed batch hash that is recomputed at approval. "
            "A payment instruction is never a payment: `CONFIRMED` requires external provider evidence recorded by a person other than the instructor, with an exactly matching amount and a single-use provider reference. "
            "At most one live instruction exists per employee and period. Runs are `RECONCILED` only when every payable employee is independently confirmed.\n\n"
            "**Session-bound maker-checker (V002).** The service sets the verified token subject as transaction-local `medicuria.actor`; PostgreSQL triggers refuse any write by the runtime role in which a maker or checker column is not that subject, in which a checker equals the maker (for payroll runs also the submitter), in which a recorded decision identity changes, or in which no actor is present. Overtime authorisation is bound the same way. "
            "**Run variance (S06).** `GET /runs/{id}` includes `variance`: plain deltas against the most recent earlier APPROVED or RECONCILED run for the same employer and country (no tolerance or threshold is encoded; the approver judges). Amounts in different currencies are never subtracted.\n\n"
            "**Employer charges (V505).** A rule set may declare `EMPLOYER_CONTRIBUTION` components (types FIXED, PERCENT_OF_BASIC, PERCENT_OF_GROSS with optional cap, BRACKETS on gross, AMOUNT_BY_BAND: `bands` of `upTo` and `amount`, PERCENT_OF_COMPONENT: `rate` of the deduction named in `of`, which stands before it); BRACKETS may take `less` (`share`, `components`, `amount`) off the gross first, and every deduction may start at `fromGross`. The same types serve deductions; rates come only from the approved, versioned rule set. They never change gross, deductions or net. `GET /runs` and `GET /runs/{id}` return `totalEmployerCharges` (decimal string) per run; each line in `GET /runs/{id}` returns `employerCharges` and its breakdown lists the items with kind `EMPLOYER_CONTRIBUTION`. A non-zero employer figure is part of the batch hash.\n\n"
            "**Idempotency / concurrency.** Every POST needs `Idempotency-Key` (replays return the stored response); transitions carry `expectedVersion` (mismatch is `409 stale_version`)."),
    },
    "servers": [{"url": "/api/v1/hr"}], "security": [{"oidc": []}],
    "paths": paths,
    "components": {
        "securitySchemes": {"oidc": {"type": "openIdConnect", "openIdConnectUrl": "https://idp.invalid/.well-known/openid-configuration",
                                     "description": "Placeholder; issuer configured per hospital cell. Claims medicuria_cell, medicuria_facility, medicuria_permissions, medicuria_grant_expires."}},
        "parameters": {"IdempotencyKey": {"name": "Idempotency-Key", "in": "header", "required": True, "schema": {"type": "string", "format": "uuid"}}},
        "responses": {
            "Result": {"description": "Resource, page or result object (see operation description)", "content": {"application/json": {"schema": {"type": "object", "additionalProperties": True}}}},
            "Unauthorized": {"description": "identity_denied or grant_expired", "content": {"application/json": {"schema": {"$ref": "#/components/schemas/Error"}}}},
            "Forbidden": {"description": "permission_denied, grant_denied or an independence rule (*_must_be_independent)", "content": {"application/json": {"schema": {"$ref": "#/components/schemas/Error"}}}},
            "NotFound": {"description": "Absent or outside the caller's cell/facility", "content": {"application/json": {"schema": {"$ref": "#/components/schemas/Error"}}}},
            "Conflict": {"description": "stale_version, idempotency_collision, invalid_transition, period_locked, run_already_live, attendance_overlap, payment_exists, own_pay_waiting, double_payment, roster_conflict, rest_violation, coverage_gap, insufficient_leave, effective_date_conflict, reversal_requires_correction, evidence_mismatch, rules_not_approved, contract_missing, negative_net, reconciliation_incomplete, duplicate_record, department_head_exists, department_assistant_exists, assistant_required", "content": {"application/json": {"schema": {"$ref": "#/components/schemas/Error"}}}},
            "Invalid": {"description": "Semantic validation failure", "content": {"application/json": {"schema": {"$ref": "#/components/schemas/Error"}}}},
        },
        "schemas": {"Error": {"type": "object", "required": ["error", "details"], "properties": {"error": {"type": "string"}, "details": {"type": "array", "items": {"type": "string"}}}}, **schemas},
    },
    "x-permissions": {"vocabulary": perms, "checker": sorted(re.findall(r'"(m24:[a-z_]+)"', "")) or sorted(
        PERM_CONST[c] for c in ("STAFF_APPROVE", "CONTRACT_APPROVE", "ROSTER_REVIEW", "LEAVE_DECIDE", "RULES_APPROVE", "PAYROLL_APPROVE", "PAYMENT_CONFIRM", "ATTENDANCE_REVIEW", "RECRUITMENT_DECIDE", "SELF_REQUEST_DECIDE"))},
}
out = ROOT / "contracts/openapi/medicuria-m24-hr-v1.yaml"
text = yaml.safe_dump(doc, sort_keys=False, allow_unicode=True, width=140)
# --check writes nothing: it says whether the contract in the repository is the one the sources give.
if "--check" in sys.argv[1:]:
    was = out.read_text(encoding="utf-8")
    if was != text:
        sys.stdout.writelines(list(difflib.unified_diff(was.splitlines(True), text.splitlines(True), "contract", "generated", n=1))[:60])
        sys.exit("contract is stale: put hand-written routes in tools/gen_m24_openapi_extra.yaml, then run tools/gen_m24_openapi.py")
    sys.exit(0)
out.write_text(text, encoding="utf-8")
print(f"wrote {out.relative_to(ROOT)}: {sum(len(v) for v in paths.values())} operations, {len(schemas)} request schemas, {len(perms)} permissions")
