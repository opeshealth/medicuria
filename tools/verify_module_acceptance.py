#!/usr/bin/env python3
"""Validate structural integrity of MEDICURIA acceptance claims; does not certify hospital readiness."""
import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ALLOWED = {"unverified", "blocked", "verified", "not_applicable"}
SHA = re.compile(r"^[0-9a-f]{40}$")
ISO_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}(T[0-9:.]+(Z|[+-]\d{2}:\d{2})?)?$")
EVIDENCE_FIELDS = ("requirementId", "commitSha", "command", "result", "artifactUrl", "reviewer", "environment")
ACCEPTED_RESULTS = {"passed"}
PLATFORM_SPEC_CATEGORIES = ("architectureTestCases", "uxAcceptanceGates", "crossModuleJourneys", "printOutputs", "hazards")

def load(path, root=None):
    with ((root or ROOT) / path).open(encoding="utf-8") as f:
        return json.load(f)

def no_reviewer(value):
    """True when a reviewer field is empty or says that nobody independent reviewed the work."""
    return not isinstance(value, str) or not value.strip() or value.strip().lower().startswith(("none", "n/a", "author", "self"))

def validate_evidence(ev, rid, errors, prefix, verified):
    """Evidence must be well formed whatever the state of its requirement; a pass and a reviewer are needed to verify."""
    if not isinstance(ev, dict):
        errors.append(f"{prefix}:{rid}: evidence entry must be an object")
        return
    for field in EVIDENCE_FIELDS:
        if not isinstance(ev.get(field), str) or not ev[field].strip():
            errors.append(f"{prefix}:{rid}: missing evidence {field}")
    bad_reference = ev.get("requirementId") != rid or not SHA.fullmatch(str(ev.get("commitSha", "")))
    if verified and ev.get("result") not in ACCEPTED_RESULTS:
        bad_reference = True
    if bad_reference:
        errors.append(f"{prefix}:{rid}: invalid referenced evidence")
    if not str(ev.get("artifactUrl", "")).startswith("https://"):
        errors.append(f"{prefix}:{rid}: artifact URL must be HTTPS")
    if verified and no_reviewer(ev.get("reviewer")):
        errors.append(f"{prefix}:{rid}: verified evidence needs a named independent reviewer")

def validate_item(item, seen, errors, prefix):
    error_count_before = len(errors)
    rid = item.get("id")
    if not isinstance(rid, str) or not rid:
        errors.append(f"{prefix}: missing requirement id")
        return False
    if rid in seen:
        errors.append(f"{prefix}: duplicate id {rid}")
    seen.add(rid)
    state = item.get("status")
    if state not in ALLOWED:
        errors.append(f"{prefix}:{rid}: invalid state {state}")
    evidence = item.get("evidence", [])
    if not isinstance(evidence, list):
        errors.append(f"{prefix}:{rid}: evidence must be an array")
        evidence = []
    if state == "verified" and not evidence:
        errors.append(f"{prefix}:{rid}: verified without evidence")
    # Evidence attached to an unverified, blocked or not_applicable item is held to the same form rules:
    # it is what a reviewer will later be asked to rely on.
    for ev in evidence:
        validate_evidence(ev, rid, errors, prefix, state == "verified")
    if state == "not_applicable":
        if not item.get("reviewer") or not item.get("rationale"):
            errors.append(f"{prefix}:{rid}: not_applicable requires reviewer and rationale")
    if state == "blocked" and (not item.get("blocker") or not item.get("owner") or not item.get("nextAction")):
        errors.append(f"{prefix}:{rid}: blocked requires blocker, owner and nextAction")
    return state == "verified" and len(errors) == error_count_before

def coverage_review_problems(review, owner=None):
    """Why a coverageReview record is not an independent whole-specification review (empty list when it is one)."""
    if not isinstance(review, dict):
        return ["coverageReview must be an object"]
    problems = []
    if no_reviewer(review.get("reviewer")):
        problems.append("coverageReview needs a named reviewer")
    elif owner and review["reviewer"].strip().lower() == str(owner).strip().lower():
        problems.append("coverageReview reviewer is the module owner")
    if review.get("independent") is not True:
        problems.append("coverageReview must state independent: true")
    if not isinstance(review.get("reviewedAt"), str) or not ISO_DATE.fullmatch(review["reviewedAt"]):
        problems.append("coverageReview needs an ISO reviewedAt date")
    if not SHA.fullmatch(str(review.get("commitSha", ""))):
        problems.append("coverageReview needs the full commit SHA that was reviewed")
    if not str(review.get("artifactUrl", "")).startswith("https://"):
        problems.append("coverageReview needs an HTTPS artifactUrl for the review record")
    return problems

def coverage_errors(d, module):
    errors = []
    complete = d.get("coverageComplete")
    review = d.get("coverageReview")
    if not isinstance(complete, bool):
        errors.append(f"{module}: coverageComplete must be true or false")
    problems = coverage_review_problems(review, d.get("owner")) if review is not None else []
    for problem in problems:
        errors.append(f"{module}: {problem}")
    if complete is True and (review is None or problems or d.get("missingFullSpecExtraction")):
        errors.append(f"{module}: coverageComplete without full specification review")
    return errors

def audit(root=ROOT):
    errors = []
    canonical = load("registers/canonical-modules.json", root)["module_register"]
    screen_file = load("registers/canonical-screens.json", root)
    screens = screen_file["screen_register"]
    platform = load("registers/acceptance/platform.json", root)
    status = load("registers/acceptance/status.json", root)
    ids = [m["id"] for m in canonical]
    screen_ids = [s["id"] for s in screens]
    if not ids or len(set(ids)) != len(ids):
        errors.append("canonical module ids are empty or not unique")
    if not screen_ids or len(set(screen_ids)) != len(screen_ids):
        errors.append("canonical screen ids are empty or not unique")
    for s in screens:
        if s["module"] != "SHARED" and s["module"] not in ids:
            errors.append(f"{s['id']}: screen belongs to unknown module {s['module']}")
    module_screen_total = sum(1 for s in screens if s["module"] != "SHARED")
    derived = {"moduleCount": len(ids), "canonicalScreenCount": len(screens), "moduleScreenCount": module_screen_total, "sharedScreenCount": len(screens) - module_screen_total}
    for key, value in derived.items():
        if platform.get(key) != value:
            errors.append(f"platform {key} records {platform.get(key)} but the canonical registers give {value}")
    if screen_file.get("total_screens") != len(screens):
        errors.append(f"canonical total_screens records {screen_file.get('total_screens')} but the register lists {len(screens)}")
    if platform.get("hospitalProductionRelease") != "DENIED":
        errors.append("baseline policy must not claim hospital release")
    if status.get("state") == "BASELINE_UNVERIFIED":
        if status.get("fullyEngineeringAccepted") != 0 or status.get("clinicallyProductionAuthorized") != 0:
            errors.append("baseline cannot assert accepted modules")
    all_screens = set()
    report = []
    for m in canonical:
        module = m["id"]
        stem = m["fileStem"]
        d = load(f"registers/acceptance/modules/{stem}.json", root)
        if d.get("moduleId") != module:
            errors.append(f"{module}: mismatched moduleId")
        expected = {s["id"] for s in screens if s["module"] == module}
        recorded = d.get("canonicalScreenIds", [])
        if set(recorded) != expected or len(recorded) != len(expected):
            errors.append(f"{module}: canonical screen mismatch")
        all_screens.update(recorded)
        reqs = d.get("requirements", [])
        if not isinstance(reqs, list):
            errors.append(f"{module}: missing requirements")
            continue
        seen = set()
        verified = sum(validate_item(it, seen, errors, module) for it in reqs)
        for sid in sorted(expected):
            if sid not in seen:
                errors.append(f"{module}: screen requirement missing {sid}")
        gates = {g["id"] for g in platform["gates"]}
        for gate in gates:
            if f"{module}-GATE-{gate.upper()}" not in seen:
                errors.append(f"{module}: missing gate {gate}")
        if f"{module}-LIFECYCLE" not in seen:
            errors.append(f"{module}: missing lifecycle invariant")
        errors.extend(coverage_errors(d, module))
        fully = bool(reqs) and verified == len(reqs) and d.get("coverageComplete") is True
        if d.get("engineeringAccepted") and not fully:
            errors.append(f"{module}: engineeringAccepted without all verified and complete coverage")
        if d.get("productionAuthorized"):
            errors.append(f"{module}: productionAuthorized requires separate independently signed release process")
        report.append({"id":module,"tracked":len(reqs),"verified":verified,"coverageComplete":d.get("coverageComplete") is True,"verifiedPercent":round(100*verified/len(reqs),2) if reqs else 0,"engineeringAccepted":d.get("engineeringAccepted") is True})
    # Global requirements are independent of per-module engineering completion.
    pitems = platform.get("requirements", [])
    platform_spec = load("registers/acceptance/specifications/platform.json", root)
    extracted_platform = sum(len(platform_spec.get(category, [])) for category in PLATFORM_SPEC_CATEGORIES)
    if not pitems or len(pitems) != extracted_platform:
        errors.append(f"expected {extracted_platform} platform acceptance requirements (one per extracted platform item); saw {len(pitems)}")
    pseen = set()
    for item in pitems:
        validate_item(item, pseen, errors, "PLATFORM")
    shared = load("registers/acceptance/shared-screens.json", root)
    seen = set()
    for item in shared["requirements"]:
        validate_item(item, seen, errors, "SHARED")
    expected_shared = {s["id"] for s in screens if s["module"] == "SHARED"}
    if seen != expected_shared or all_screens & seen or (all_screens | seen) != set(screen_ids):
        errors.append("shared or module screen coverage mismatch")
    status_modules = {x["id"]: x for x in status.get("modules", [])}
    if set(status_modules) != set(ids) or len(status.get("modules", [])) != len(ids):
        errors.append(f"status register does not cover exactly the {len(ids)} canonical modules")
    else:
        for x in report:
            state = status_modules[x["id"]]
            if state.get("verifiedRequirements") != x["verified"] or state.get("trackedRequirements") != x["tracked"] or state.get("verifiedPercent") != x["verifiedPercent"] or state.get("engineeringAccepted") != x["engineeringAccepted"] or state.get("coverageComplete") != x["coverageComplete"]:
                errors.append(f"{x['id']}: stale acceptance status (refresh same PR)")
    if status.get("fullyEngineeringAccepted") != sum(x["engineeringAccepted"] for x in report):
        errors.append("stale accepted module count")
    return errors, report

def self_test():
    errors = []
    assert not validate_item({"id":"X","status":"verified","evidence":[]},set(),errors,"test")
    assert any("without evidence" in e for e in errors)
    errors = []
    seen = set()
    validate_item({"id":"X","status":"unverified","evidence":[]},seen,errors,"test")
    validate_item({"id":"X","status":"unverified","evidence":[]},seen,errors,"test")
    assert any("duplicate" in e for e in errors)
    print("Acceptance negative-case checks passed")

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        self_test()
    else:
        errors, report = audit()
        print(json.dumps({"schemaVersion":"medicuria.acceptance-audit.v1","moduleCount":len(report),"accepted":sum(x["engineeringAccepted"] for x in report),"modules":report,"errors":errors},indent=2))
        if errors:
            raise SystemExit(1)
