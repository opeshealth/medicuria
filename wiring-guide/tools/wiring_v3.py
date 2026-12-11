#!/usr/bin/env python3
"""MEDICURIA v3 source-backed wiring inventory and evidence *metadata* validator.

No clinical approval, live environment access or source code is inferred. Structural
validation is not functional acceptance; runtime proof requires independent tests.

Run from repository root. Standard library only.
"""
from __future__ import annotations
import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path

MODULES = [f"M{i:02d}" for i in range(1, 41)]
SHA = re.compile(r"^[a-f0-9]{40}$")
STATES = {"NOT_VERIFIED", "BROKEN", "MISSING", "BLOCKED_EXTERNAL", "EVIDENCE_RECORDED", "NOT_APPLICABLE"}
KINDS = {"READ", "WRITE", "NAVIGATE", "REPORT", "PRINT", "SIGN", "MOBILE", "OFFLINE", "EVENT", "LOCAL", "UNMAPPED"}
PROOF_FIELDS = ["command", "artifactUrl", "testedHeadSha", "environment", "reviewer", "result", "assertion"]
SCREEN_PROOFS = ["authorizedNavigation", "allActionsEnumerated", "enFr", "uiStates", "responsive", "accessibility", "negativePermissions", "traceableSource", "applicableReportsNative"]


def jload(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))


def jdump(p, obj):
    p = Path(p)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def ownership(m):
    n = int(m[1:]); return "claude_original" if 1 <= n <= 13 or 21 <= n <= 27 else "claude_newest"


def repository(root):
    reg = jload(root / "registers/canonical-screens.json")
    modules = jload(root / "registers/canonical-modules.json")["module_register"]
    screens = reg["screen_register"]
    cat = jload(root / "apps/web/lib/app-shell/catalog.json")
    navs = cat["shared"]["screens"] + [s for group in cat["groups"] for m in group["modules"] for s in m["screens"]]
    workflows = jload(root / "registers/ui-cross-module-workflow-14.json")["flows"]
    if [x["id"] for x in modules] != MODULES:
        raise ValueError("expected exactly M01..M40 in canonical module order")
    allids = [s["id"] for s in screens]
    navids = [s["id"] for s in navs]
    if not allids or len(set(allids)) != len(allids) or Counter(allids) != Counter(navids):
        raise ValueError("screen register and navigation catalogue do not hold exactly the same unique canonical IDs")
    counts = Counter(s["module"] for s in screens)
    if counts["SHARED"] < 1 or any(counts[m] < 1 for m in MODULES) or counts["SHARED"] + sum(counts[m] for m in MODULES) != len(screens):
        raise ValueError("every screen must belong to SHARED or one of M01..M40, and each must have at least one screen")
    if len(workflows) != 14 or len({w["id"] for w in workflows}) != 14:
        raise ValueError("expected 14 unique canonical journey IDs")
    stems = {m["id"]: m.get("fileStem", m["id"]) for m in modules}
    stems["SHARED"] = "SHARED"
    return screens, {x["id"]: x for x in navs}, workflows, stems


def source_route_candidates(route):
    path = route.split("#", 1)[0].split("?", 1)[0].strip("/")
    parts = path.split("/")
    return [f"apps/web/app/{path}/page.tsx", f"apps/web/app/{'/'.join(parts[:-1])}/[screenId]/page.tsx", f"apps/web/app/{'/'.join(parts[:-1])}/[screen]/page.tsx"]


def blank_evidence():
    return {"result": "NOT_RUN", "testedHeadSha": "", "command": "", "artifactUrl": "", "environment": "", "reviewer": "", "assertion": ""}


def make_manifest(module, rows, navs, workflows, root):
    screens = []
    for row in rows:
        sid = row["id"]
        route = navs[sid]["route"]
        internal = "/portal/patient" if route.startswith("/portal/") else "/workforce/clinical/" + sid
        candidate = [p for p in source_route_candidates(internal) if (root / p).is_file()]
        screens.append({
            "id": sid, "route": route, "name": row["name"], "sourcePageCandidates": candidate,
            "actionInventoryReviewed": False, "actionInventoryReviewer": "", "screenProof": {k: False for k in SCREEN_PROOFS},
            "actions": [{"id": f"{sid}-PRIMARY", "label": row.get("primary_action", ""), "kind": "UNMAPPED", "state": "NOT_VERIFIED",
                         "source": {"uiPath": "", "bffPath": "", "apiOperation": "", "javaPath": "", "dbPath": "", "consumerPath": ""},
                         "request": {"method": "", "route": "", "role": "", "patientScope": "", "tenantCellScope": "", "idempotency": "NOT_ASSESSED"},
                         "proof": [], "reason": "", "exceptionOwner": ""}]
        })
    return {"schemaVersion": "medicuria.wiring.v3", "moduleId": module, "owner": ownership(module) if module != "SHARED" else "p03_shared_integration",
            "sourceMainSha": "", "testedHeadSha": "", "sourceComparedWithMain": False, "fullRequirementsCrosswalkReviewed": False,
            "migrationVersionsReviewed": False, "sharedFilesLeaseReviewed": False,
            "dependencyContracts": [], "screens": screens, "crossModuleJourneys": [w["id"] for w in workflows if any(s["id"] in w.get("ids", []) for s in screens)],
            "journeyEvidence": [], "externalIntegrations": [], "reportPrintEvidence": [], "mobileDeviceEvidence": [],
            "dbRlsEvidence": [], "nativeEnFrEvidence": [], "browserE2eSummary": "", "requiredChecksUrl": "",
            "formalCertification": "NOT_STARTED", "engineeringStatus": "NOT_VERIFIED",
            "limits": ["Scaffold only. Neither source presence nor route reachability proves working wiring."]}


def manifest_path(root, stem):
    return root / "wiring-guide" / "manifests" / (stem + ".json")


def scaffold(args):
    root = Path(args.repo).resolve(); screens, navs, journeys, stems = repository(root)
    which = [args.module] if args.module else ["SHARED"] + MODULES
    if any(m not in MODULES + ["SHARED"] for m in which):
        raise ValueError("unknown module")
    rows = []
    for mid in which:
        path = Path(args.out_dir) / f"{stems[mid]}.json" if args.out_dir else manifest_path(root, stems[mid])
        if path.exists():
            rows.append({"module": mid, "result": "PRESERVED_EXISTING"}); continue
        m = make_manifest(mid, [s for s in screens if s["module"] == mid], navs, journeys, root)
        jdump(path, m)
        rows.append({"module": mid, "result": "SCAFFOLDED_UNVERIFIED", "screens": len(m["screens"])})
    print(json.dumps({"kind": "SCAFFOLD_ONLY", "rows": rows}, indent=2)); return 0


def valid_sha(s):
    return bool(SHA.fullmatch(str(s)))


def evidence_proof(p, head):
    issues = []
    for f in PROOF_FIELDS:
        if not str(p.get(f, "")).strip(): issues.append(f"missing proof.{f}")
    if p.get("result") != "PASS": issues.append("proof result must be PASS")
    if p.get("testedHeadSha") != head: issues.append("evidence not tied to exact recorded HEAD")
    if p.get("artifactUrl") and not p["artifactUrl"].startswith("https://"): issues.append("artifact URL must be HTTPS")
    return issues


def audit(args):
    root = Path(args.repo).resolve(); screens, navs, journeys, stems = repository(root)
    ids = [args.module] if args.module else ["SHARED"] + MODULES
    if any(m not in MODULES + ["SHARED"] for m in ids): raise ValueError("unknown module selection")
    errors, warnings, records = [], [], []
    for mid in ids:
        file = manifest_path(root, stems[mid])
        if not file.is_file(): errors.append(f"{mid}: missing manifest {file.relative_to(root)}"); continue
        m = jload(file)
        expected = [s["id"] for s in screens if s["module"] == mid]
        got = [s.get("id") for s in m.get("screens", [])]
        if m.get("schemaVersion") != "medicuria.wiring.v3": errors.append(f"{mid}: schema version mismatch")
        if m.get("moduleId") != mid: errors.append(f"{mid}: moduleId mismatch")
        if m.get("owner") != (ownership(mid) if mid != "SHARED" else "p03_shared_integration"): errors.append(f"{mid}: exclusive ownership mismatch")
        if len(got) != len(expected) or Counter(got) != Counter(expected): errors.append(f"{mid}: canonical screen coverage mismatch")
        expected_journeys = {w["id"] for w in journeys if any(sid in w.get("ids", []) for sid in expected)}
        if set(m.get("crossModuleJourneys", [])) != expected_journeys: errors.append(f"{mid}: cross-module journey IDs drift")
        actions_count = Counter(); proof_count = 0
        for s in m.get("screens", []):
            sid = s.get("id", "?")
            if sid not in navs: errors.append(f"{mid}: screen {sid} absent from catalog"); continue
            if s.get("route") != navs[sid]["route"]: errors.append(f"{sid}: navigation route differs from catalog")
            if not s.get("actions") or not isinstance(s["actions"], list): errors.append(f"{sid}: no actions in inventory"); continue
            ids_in_screen = [a.get("id") for a in s["actions"]]
            if len(ids_in_screen) != len(set(ids_in_screen)) or any(not x for x in ids_in_screen): errors.append(f"{sid}: duplicate/blank action IDs")
            if s.get("screenProof") is None or any(key not in s["screenProof"] or not isinstance(s["screenProof"][key], bool) for key in SCREEN_PROOFS):
                errors.append(f"{sid}: incomplete typed screen proof object")
            for a in s["actions"]:
                status, kind = a.get("state"), a.get("kind")
                if status not in STATES or kind not in KINDS: errors.append(f"{sid}: invalid action state/kind"); continue
                actions_count[status] += 1
                if status == "EVIDENCE_RECORDED": proof_count += 1
                if args.mode != "proof": continue
                if status == "NOT_APPLICABLE":
                    if not a.get("reviewer") or not a.get("reason"): errors.append(f"{sid}:{a.get('id')}: N/A needs independent reviewer and reason")
                    continue
                if status != "EVIDENCE_RECORDED": errors.append(f"{sid}:{a.get('id')}: {status} is not verified")
                else:
                    if kind == "UNMAPPED": errors.append(f"{sid}:{a.get('id')}: missing kind")
                    source = a.get("source") or {}
                    if not source.get("uiPath") or not (root / str(source["uiPath"])).is_file(): errors.append(f"{sid}:{a.get('id')}: missing real UI source")
                    if kind in ("READ", "WRITE", "REPORT", "PRINT", "SIGN", "EVENT", "MOBILE", "OFFLINE"):
                        if not source.get("bffPath") or not (root / str(source["bffPath"])).is_file(): errors.append(f"{sid}:{a.get('id')}: missing authenticated BFF source")
                    if kind == "WRITE" and (not source.get("javaPath") or not (root / str(source["javaPath"])).is_file()): errors.append(f"{sid}:{a.get('id')}: missing backend source for write")
                    proof = a.get("proof", [])
                    if not proof: errors.append(f"{sid}:{a.get('id')}: no executed test evidence")
                    for p in proof:
                        for err in evidence_proof(p, m.get("testedHeadSha")): errors.append(f"{sid}:{a.get('id')}: {err}")
        if args.mode == "proof":
            head = m.get("testedHeadSha")
            if not valid_sha(head): errors.append(f"{mid}: invalid exact-head SHA")
            if not m.get("sourceComparedWithMain") or not m.get("fullRequirementsCrosswalkReviewed") or not m.get("migrationVersionsReviewed") or not m.get("sharedFilesLeaseReviewed"):
                errors.append(f"{mid}: missing main/spec/migration/file lease review")
            if not m.get("requiredChecksUrl") or not str(m["requiredChecksUrl"]).startswith("https://"): errors.append(f"{mid}: exact-head CI URL absent")
            for s in m.get("screens", []):
                if not s.get("actionInventoryReviewed") or not s.get("actionInventoryReviewer"): errors.append(f"{s['id']}: full secondary action inventory review absent")
                for f in SCREEN_PROOFS:
                    if s.get("screenProof", {}).get(f) is not True: errors.append(f"{s['id']}: screen proof {f} incomplete")
            if m.get("formalCertification") != "NOT_STARTED": errors.append(f"{mid}: formal certification claim forbidden in build phase")
            if m.get("engineeringStatus") == "COMPLETE" : errors.append(f"{mid}: static proof checker must not mark module COMPLETE")
            if m.get("browserE2eSummary"):
                p = root / str(m["browserE2eSummary"])
                if not p.is_file(): errors.append(f"{mid}: missing browser summary file")
                else:
                    q = jload(p)
                    if q.get("failed", 0) or q.get("blocked", 0): errors.append(f"{mid}: browser E2E contains FAIL/BLOCKED")
            else: errors.append(f"{mid}: browser E2E summary missing")
            if not m.get("dbRlsEvidence") and mid != "SHARED": errors.append(f"{mid}: missing restricted role/RLS evidence")
            for journey in m.get("crossModuleJourneys", []):
                if not any(p.get("journeyId") == journey and p.get("result") == "PASS" for p in m.get("journeyEvidence", [])):
                    errors.append(f"{mid}: no verified consumer handoff for {journey}")
            # Domain-level external/provider gates must remain explicit, not silently marked done.
            for ext in m.get("externalIntegrations", []):
                if ext.get("status") != "VERIFIED_REAL_PROVIDER_OR_HARDWARE": errors.append(f"{mid}: external dependency not independently verified: {ext.get('name')}")
        records.append({"module": mid, "screens": len(got), "actions": sum(actions_count.values()), "actionStates": actions_count,
                        "warning": "SOURCE_OR_METADATA_NOT_RUNTIME_PROOF"})
    status = "SCHEMA_PASS_NOT_COMPLETION" if not errors else "FAIL"
    print(json.dumps({"mode": args.mode, "result": status, "screensInspected": sum(x["screens"] for x in records),
                      "modulesInspected": len(records), "records": records, "errors": errors, "warnings": warnings}, indent=2, ensure_ascii=False, default=dict))
    return 0 if not errors else 1


def e2e_gate(args):
    s = jload(args.summary)
    allresults = s.get("results", [])
    errors = []
    if s.get("failed", 0) != 0: errors.append("failed browser steps")
    if s.get("blocked", 0) != 0: errors.append("blocked browser steps")
    if s.get("steps") != len(allresults): errors.append("steps count disagrees with result rows")
    if any(r.get("status") != "PASS" for r in allresults): errors.append("non-PASS result present")
    for mid in [x.strip() for x in args.required.split(",") if x.strip()]:
        for lang in ("en", "fr"):
            if not any(r.get("id") == mid and r.get("lang") == lang and r.get("status") == "PASS" for r in allresults):
                errors.append(f"{mid}: no PASS for {lang}")
    print(json.dumps({"kind":"BROWSER_STEP_GATE_NOT_FULL_SCREEN_PROOF", "result":"PASS" if not errors else "FAIL", "errors":errors},indent=2))
    return bool(errors)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", default=".")
    sp = parser.add_subparsers(dest="cmd", required=True)
    p = sp.add_parser("scaffold"); p.add_argument("--module"); p.add_argument("--out-dir")
    p = sp.add_parser("audit"); p.add_argument("--mode", choices=["structure", "proof"], default="structure"); p.add_argument("--module")
    p = sp.add_parser("e2e-gate"); p.add_argument("--summary", required=True); p.add_argument("--required", required=True)
    a = parser.parse_args(argv)
    try:
        return int({"scaffold": scaffold, "audit": audit, "e2e-gate": e2e_gate}[a.cmd](a))
    except (OSError, ValueError, KeyError, TypeError, json.JSONDecodeError) as e:
        print("BLOCKED: " + str(e), file=sys.stderr)
        return 2

if __name__ == "__main__":
    sys.exit(main())