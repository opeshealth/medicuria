#!/usr/bin/env python3
"""Source-aware wiring inventory and evidence-integrity gate for MEDICURIA.

Run from a clone of the canonical repository. It NEVER claims actual clinical approval,
executes no migration, and intentionally cannot infer working API/DB connections.

Commands:
 python3 "wiring-guide/tools/medicuria_wiring_gate.py" scaffold --module M01 --out "wiring-guide/manifests/patient-registration.json"
 python3 "wiring-guide/tools/medicuria_wiring_gate.py" check --module M01 --manifest "wiring-guide/manifests/patient-registration.json"
 python3 "wiring-guide/tools/medicuria_wiring_gate.py" e2e-summary --file e2e-synthetic-results/summary.json --required M01
"""
import argparse
import json
import re
import sys
from pathlib import Path

REQUIRED_ACTION_FIELDS = ("uiHandler", "bffSourcePath", "bffEndpoint", "httpMethod", "apiContract", "javaHandler", "dbTransaction", "testCommand", "artifactUrl", "testedHeadSha")
SHA_RE = re.compile(r"^[0-9a-f]{40}$")
STATES = {"NOT_VERIFIED", "BROKEN", "MISSING", "EVIDENCE_RECORDED", "EXTERNALLY_BLOCKED"}


def load(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def save(path, data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def repo_data(root):
    screens = load(root / "registers/canonical-screens.json")["screen_register"]
    if not screens or len({s["id"] for s in screens}) != len(screens):
        raise ValueError("canonical-screens.json has no screens or repeats a screen id")
    cat = load(root / "apps/web/lib/app-shell/catalog.json")
    entries = cat["shared"]["screens"] + [s for g in cat["groups"] for m in g["modules"] for s in m["screens"]]
    if len(entries) != len(screens) or len({s["id"] for s in entries}) != len(entries):
        raise ValueError("app-shell catalog does not hold the same number of distinct screens as canonical-screens.json")
    if {s["id"] for s in entries} != {s["id"] for s in screens}:
        raise ValueError("app-shell screen IDs differ from canonical screen register")
    return screens, {s["id"]: s for s in entries}


def route_candidates(route):
    # A fragment can select a task inside a real route; it is NOT a Next.js route.
    route = route.split("#", 1)[0].split("?", 1)[0].strip("/")
    root = "apps/web/app/" + route
    parent = "apps/web/app/" + "/".join(route.split("/")[:-1])
    return [root + "/page.tsx", parent + "/[screenId]/page.tsx", parent + "/[screen]/page.tsx"]


def scaffold(args):
    root = Path(args.repo).resolve()
    canon, cat = repo_data(root)
    screen_rows = [s for s in canon if s["module"] == args.module]
    if not screen_rows:
        raise ValueError("module not in canonical register: " + args.module)
    owner = "claude_original" if int(args.module[1:]) in set(range(1, 14)) | set(range(21, 28)) else "claude_newest"
    rows = []
    for s in screen_rows:
        nav = cat[s["id"]]
        candidates = [p for p in route_candidates(nav["route"]) if (root / p).is_file()]
        rows.append({
            "id": s["id"], "name": s["name"], "navigationRoute": nav["route"],
            "pageFileCandidates": candidates,
            "primaryAction": s.get("primary_action", ""),
            "requiredActionsInventoryComplete": False,
            "actions": [{"label": s.get("primary_action", ""), "state": "NOT_VERIFIED",
                         "uiHandler": "", "bffSourcePath": "", "bffEndpoint": "", "httpMethod": "", "apiContract": "",
                         "javaHandler": "", "dbTransaction": "", "testCommand": "",
                         "artifactUrl": "", "testedHeadSha": ""}],
            "uiStatesTested": False, "enFrTested": False, "negativeAuthorizationTested": False,
            "readAfterWriteTested": False, "responsiveTested": False,
            "printOrNativeAssessment": "NOT_ASSESSED"
        })
    modules = load(root / "registers/canonical-modules.json")["module_register"]
    stem = next(m.get("fileStem", m["id"]) for m in modules if m["id"] == args.module)
    data = {
        "schemaVersion": "2.0", "moduleId": args.module, "owner": owner,
        "baselineSha": "", "prHeadSha": "", "dependencyContracts": [],
        "moduleRequirementCrosswalk": "registers/acceptance/modules/" + stem + ".json",
        "screens": rows, "integrationE2eSummary": "", "requiredChecksUrl": "",
        "sourceComparedWithMain": False, "migrationUniquenessProven": False,
        "sharedFileLeasesChecked": False, "status": "NOT_VERIFIED",
        "limitations": ["This is an inventory only. Existing page files and routes do not prove any action works."]
    }
    save(args.out, data)
    print(f"Wrote {args.out}: {len(rows)} canonical screens; all actions NOT_VERIFIED")
    return 0


def check(args):
    root = Path(args.repo).resolve()
    canon, cat = repo_data(root)
    m = load(args.manifest)
    errors, cautions = [], []
    expected = {s["id"] for s in canon if s["module"] == args.module}
    actual = [s.get("id") for s in m.get("screens", [])]
    if m.get("moduleId") != args.module or set(actual) != expected or len(actual) != len(expected):
        errors.append("missing, duplicated or mismatched canonical module screen IDs")
    owner = "claude_original" if int(args.module[1:]) in set(range(1, 14)) | set(range(21, 28)) else "claude_newest"
    if m.get("owner") != owner:
        errors.append("module owner does not match exclusive 20/20 allocation")
    if m.get("status") == "FUNCTIONALLY_WIRED":
        errors.append("Forbidden: this static evidence checker cannot authorize FUNCTIONALLY_WIRED")
    for s in m.get("screens", []):
        sid = s.get("id", "?")
        if sid not in cat:
            errors.append(f"{sid}: missing from app-shell catalog")
            continue
        if s.get("navigationRoute") != cat[sid]["route"]:
            errors.append(f"{sid}: route drift; use app-shell catalog, including noncanonical portal/revenue routes")
        existing = [p for p in route_candidates(cat[sid]["route"]) if (root / p).is_file()]
        if not existing:
            errors.append(f"{sid}: no Next.js route file for {cat[sid]['route']}")
        if not s.get("requiredActionsInventoryComplete"):
            errors.append(f"{sid}: all buttons/forms/tabs/dialogs/print actions not yet inventoried")
        if not s.get("actions"):
            errors.append(f"{sid}: no actions mapped")
        for action in s.get("actions", []):
            label = action.get("label", "?")
            if action.get("state") not in STATES:
                errors.append(f"{sid}:{label}: unrecognized state")
            if action.get("state") != "EVIDENCE_RECORDED":
                errors.append(f"{sid}:{label}: lacks recorded wiring evidence ({action.get('state')})")
                continue
            for key in REQUIRED_ACTION_FIELDS:
                if not str(action.get(key, "")).strip():
                    errors.append(f"{sid}:{label}: missing {key}")
            if action.get("httpMethod") and action["httpMethod"] not in ("GET", "POST", "PUT", "PATCH", "DELETE", "EVENT", "LOCAL"):
                errors.append(f"{sid}:{label}: unknown method")
            if action.get("bffEndpoint") and not str(action["bffEndpoint"]).startswith("/"):
                errors.append(f"{sid}:{label}: BFF endpoint should be an absolute path")
            for key in ("uiHandler", "bffSourcePath", "apiContract", "javaHandler", "dbTransaction"):
                p = action.get(key, "")
                # Any path must resolve to a tracked source path, optionally with :line or #symbol.
                rel = str(p).split("#", 1)[0].split(":", 1)[0]
                if rel and not (root / rel).is_file():
                    errors.append(f"{sid}:{label}: missing source file {rel}")
            if action.get("testedHeadSha") and not SHA_RE.fullmatch(action["testedHeadSha"]):
                errors.append(f"{sid}:{label}: invalid immutable tested SHA")
            if action.get("artifactUrl") and not str(action["artifactUrl"]).startswith("https://"):
                errors.append(f"{sid}:{label}: artifact needs HTTPS URL")
        for f in ("uiStatesTested", "enFrTested", "negativeAuthorizationTested", "readAfterWriteTested", "responsiveTested"):
            if s.get(f) is not True:
                errors.append(f"{sid}: {f} missing")
        if s.get("printOrNativeAssessment") == "NOT_ASSESSED":
            errors.append(f"{sid}: print/native applicability not assessed")
    for f in ("sourceComparedWithMain", "migrationUniquenessProven", "sharedFileLeasesChecked"):
        if m.get(f) is not True:
            errors.append(f"{f}: not evidenced")
    if not SHA_RE.fullmatch(str(m.get("prHeadSha", ""))):
        errors.append("PR exact-head SHA missing/invalid")
    if not m.get("requiredChecksUrl"):
        errors.append("exact-head CI URL missing")
    if not m.get("integrationE2eSummary"):
        errors.append("real browser integration summary path missing")
    else:
        summary_path = root / m["integrationE2eSummary"]
        if not summary_path.is_file():
            errors.append("browser integration summary artifact not present locally")
        else:
            summary = load(summary_path)
            if summary.get("failed", 0) or summary.get("blocked", 0):
                errors.append("E2E summary contains FAIL or BLOCKED (both are nonpass)")
    print(json.dumps({"module": args.module, "kind": "STATIC_MANIFEST_EVIDENCE_AUDIT_NOT_RUNTIME_CERTIFICATION",
                      "result": "BLOCKED" if errors else "EVIDENCE_METADATA_PRESENT_NEEDS_INDEPENDENT_REVIEW",
                      "errors": errors, "cautions": cautions}, indent=2, ensure_ascii=False))
    return 1 if errors else 0


def e2e_summary(args):
    data = load(args.file)
    rows = data.get("results", [])
    required = [x.strip() for x in args.required.split(",") if x.strip()]
    errors = []
    if data.get("failed", 0): errors.append(f"{data['failed']} failed steps")
    if data.get("blocked", 0): errors.append(f"{data['blocked']} blocked steps (legacy E2E runner may exit 0 despite BLOCKED)")
    for mod in required:
        subset = [r for r in rows if r.get("id") == mod]
        for lang in ("en", "fr"):
            matches = [r for r in subset if r.get("lang") == lang and r.get("status") == "PASS"]
            if not matches:
                errors.append(f"{mod}: missing PASS for {lang}")
    if not rows: errors.append("summary contains no steps")
    print(json.dumps({"kind": "SYNTHETIC_BROWSER_STEP_GATE", "required": required,
                      "result": "BLOCKED" if errors else "STEP_EVIDENCE_PASSED_NOT_FULL_MODULE_ACCEPTANCE",
                      "errors": errors}, indent=2))
    return 1 if errors else 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", default=".", help="path of checked out MEDICURIA repository")
    commands = parser.add_subparsers(dest="cmd", required=True)
    s = commands.add_parser("scaffold"); s.add_argument("--module", required=True); s.add_argument("--out", required=True)
    c = commands.add_parser("check"); c.add_argument("--module", required=True); c.add_argument("--manifest", required=True)
    e = commands.add_parser("e2e-summary"); e.add_argument("--file", required=True); e.add_argument("--required", required=True)
    args = parser.parse_args()
    try:
        return {"scaffold": scaffold, "check": check, "e2e-summary": e2e_summary}[args.cmd](args)
    except (OSError, ValueError, KeyError, json.JSONDecodeError) as exc:
        print(f"BLOCKED: {exc}", file=sys.stderr)
        return 2

if __name__ == "__main__":
    sys.exit(main())