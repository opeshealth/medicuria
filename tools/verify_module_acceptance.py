#!/usr/bin/env python3
"""Validate structural integrity of MEDICURIA acceptance claims; does not certify hospital readiness."""
import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ALLOWED = {"unverified", "blocked", "verified", "not_applicable"}
SHA = re.compile(r"^[0-9a-f]{40}$")

def load(path):
    with (ROOT / path).open(encoding="utf-8") as f:
        return json.load(f)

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
    if state == "verified":
        if not evidence:
            errors.append(f"{prefix}:{rid}: verified without evidence")
        for ev in evidence:
            for field in ("requirementId", "commitSha", "command", "result", "artifactUrl", "reviewer", "environment"):
                if not isinstance(ev.get(field), str) or not ev[field].strip():
                    errors.append(f"{prefix}:{rid}: missing evidence {field}")
            if ev.get("requirementId") != rid or ev.get("result") != "passed" or not SHA.fullmatch(ev.get("commitSha", "")):
                errors.append(f"{prefix}:{rid}: invalid referenced evidence")
            if not str(ev.get("artifactUrl", "")).startswith("https://"):
                errors.append(f"{prefix}:{rid}: artifact URL must be HTTPS")
    if state == "not_applicable":
        if not item.get("reviewer") or not item.get("rationale"):
            errors.append(f"{prefix}:{rid}: not_applicable requires reviewer and rationale")
    if state == "blocked" and (not item.get("blocker") or not item.get("owner") or not item.get("nextAction")):
        errors.append(f"{prefix}:{rid}: blocked requires blocker, owner and nextAction")
    return state == "verified" and len(errors) == error_count_before

def audit(root=ROOT):
    errors = []
    canonical = load("registers/canonical-modules.json")["module_register"]
    screens = load("registers/canonical-screens.json")["screen_register"]
    platform = load("registers/acceptance/platform.json")
    status = load("registers/acceptance/status.json")
    ids = [m["id"] for m in canonical]
    if len(ids) != 40 or len(set(ids)) != 40:
        errors.append("canonical module count not exactly 40 unique")
    if len(screens) != 261 or len({s["id"] for s in screens}) != 261:
        errors.append("canonical screen count not exactly 261 unique")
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
        d = load(f"registers/acceptance/modules/{stem}.json")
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
        for sid in expected:
            if sid not in seen:
                errors.append(f"{module}: screen requirement missing {sid}")
        gates = {g["id"] for g in platform["gates"]}
        for gate in gates:
            if f"{module}-GATE-{gate.upper()}" not in seen:
                errors.append(f"{module}: missing gate {gate}")
        if f"{module}-LIFECYCLE" not in seen:
            errors.append(f"{module}: missing lifecycle invariant")
        if d.get("coverageComplete") and (not d.get("coverageReview") or d.get("missingFullSpecExtraction")):
            errors.append(f"{module}: coverageComplete without full specification review")
        fully = bool(reqs) and verified == len(reqs) and d.get("coverageComplete") is True
        if d.get("engineeringAccepted") and not fully:
            errors.append(f"{module}: engineeringAccepted without all verified and complete coverage")
        if d.get("productionAuthorized"):
            errors.append(f"{module}: productionAuthorized requires separate independently signed release process")
        report.append({"id":module,"tracked":len(reqs),"verified":verified,"coverageComplete":d.get("coverageComplete") is True,"verifiedPercent":round(100*verified/len(reqs),2) if reqs else 0,"engineeringAccepted":d.get("engineeringAccepted") is True})
    # Global requirements are independent of per-module engineering completion.
    pitems = platform.get("requirements", [])
    if len(pitems) != 72:
        errors.append("expected 72 platform acceptance requirements")
    pseen = set()
    for item in pitems:
        validate_item(item, pseen, errors, "PLATFORM")
    shared = load("registers/acceptance/shared-screens.json")
    seen = set()
    for item in shared["requirements"]:
        validate_item(item, seen, errors, "SHARED")
    expected_shared = {s["id"] for s in screens if s["module"] == "SHARED"}
    if seen != expected_shared or all_screens & seen or len(all_screens | seen) != 261:
        errors.append("shared or module screen coverage mismatch")
    status_modules = {x["id"]: x for x in status.get("modules", [])}
    if set(status_modules) != set(ids) or len(status.get("modules", [])) != 40:
        errors.append("status register does not cover exactly 40 modules")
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
