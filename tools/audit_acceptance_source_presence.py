#!/usr/bin/env python3
"""Current-commit, path-only source attribution for Medicuria's 40 modules.

Source-path existence is NOT functional behavior, API parity, tested integration,
clinical suitability, or an authorization to write high-risk gated modules.
"""
import argparse
import json
import re
import subprocess
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
SCOPES=("services/","apps/","contracts/","tests/","packages/")
CATEGORIES=("backend","database","web","native","contract","tests","infrastructure","other")

def read(path):
    return json.loads((ROOT/path).read_text(encoding="utf-8"))

def git(command):
    return subprocess.check_output(["git",*command],cwd=ROOT).decode("utf-8")

def is_explicit(module,path):
    suffix=module.lower()
    # Require an exact MXX token in a path segment/filename, not an incidental
    # word in the file body or a shared service's unrelated API.
    return bool(re.search(r"(?<![a-z0-9])"+re.escape(suffix)+r"(?![0-9])",path.lower()))

def category(path):
    p=path.lower()
    if p.startswith(".github/workflows/"):return "infrastructure"
    if p.startswith("contracts/"):return "contract"
    if p.endswith(".sql") or "/db/" in p or "/migration/" in p:return "database"
    if p.startswith("tests/") or "/src/test/" in p or "/src/it/" in p or ".test." in p:return "tests"
    if p.startswith("apps/web/"):return "web"
    if p.startswith(("apps/staff-mobile/","apps/patient-mobile/")):return "native"
    if p.startswith(("services/","packages/")):return "backend"
    return "other"

def candidates(historical):
    owned=historical.get("owned") or {}
    paths=[]
    for label in ("anchorPaths","contracts","migrations","webPaths","tests","exemplars"):
        for path in owned.get(label) or []:
            if isinstance(path,str) and not path.startswith("/") and ".." not in Path(path).parts:
                paths.append(path)
    return sorted(set(paths))

def one_module(mid,historical,registered,owner):
    historicalPaths=candidates(historical)
    existing=sorted(p for p in historicalPaths if p in registered)
    stale=sorted(p for p in historicalPaths if p not in registered)
    explicit=sorted(p for p in registered if p.startswith(SCOPES) and is_explicit(mid,p))
    located=sorted(set(existing)|set(explicit))
    classes={name:[] for name in CATEGORIES}
    for path in located:
        classes[category(path)].append(path)
    reviewGated="independent_review" in str(owner.get("implementationAuthorization",""))
    return {
        "id":mid,
        "sourceOnly":True,
        "runtimeVerified":False,
        "clinicalAccepted":False,
        "attribution":"PATH_FOUND_REVIEW_REQUIRED" if located else "NO_ATTRIBUTABLE_PATHS_REVIEW_REQUIRED",
        "historicalForensicClassification":historical.get("classification","unknown"),
        "reviewGatedUnderIssue71":reviewGated,
        "historicalCandidateCount":len(historicalPaths),
        "historicalPathsStillPresent":existing,
        "historicalPathsNotFound":stale,
        "explicitNamedModulePaths":explicit,
        "candidateSourcePaths":located,
        "countsByType":{name:len(paths) for name,paths in classes.items()},
        "notes":"Path-level signal only. Shared paths and isolated code may not implement module behavior; no run/test/clinical acceptance inferred."
    }

def generate(paths=None,sha=None):
    if paths is None:
        raw=subprocess.check_output(["git","ls-files","-z"],cwd=ROOT)
        paths={p.decode("utf-8") for p in raw.split(b"\0") if p}
    if sha is None:sha=git(["rev-parse","HEAD"]).strip()
    mods=read("registers/canonical-modules.json")["module_register"]
    ev=read("registers/reconciliation/module-evidence.json")["modules"]
    owners=read("registers/production-completion-ownership-40-v1.json")["modules"]
    forensic={x["id"]:x for x in ev}; ownership={x["id"]:x for x in owners}
    result=[one_module(x["id"],forensic.get(x["id"],{}),paths,ownership.get(x["id"],{})) for x in mods]
    return {
        "schemaVersion":"medicuria.acceptance.source-path-inventory.v1",
        "headSha":sha,
        "moduleCount":len(mods),
        "modulesWithPaths":sum(bool(m["candidateSourcePaths"]) for m in result),
        "modulesWithNoAttributablePaths":sum(not m["candidateSourcePaths"] for m in result),
        "modulePathsNeverProveAcceptance":True,
        "issue71IndependentHumanReviewStillRequired":True,
        "modules":result
    }

def self_test():
    paths={"services/clinical-core/src/main/java/M03Triage.java","services/identity/db/m33_roles.sql",
           "apps/web/components/m11/Lab.tsx","tests/m11_lab.test.mjs"}
    assert is_explicit("M03","services/clinical-core/src/main/java/M03Triage.java")
    assert not is_explicit("M10","services/clinical-core/src/main/java/M03Triage.java")
    assert not is_explicit("M01","apps/web/components/m11/Lab.tsx")
    assert category("tests/m11_lab.test.mjs")=="tests"
    q=one_module("M11",{"classification":"unknown_insufficient_evidence"},{"tests/m11_lab.test.mjs"}, {"implementationAuthorization":"source_recovery_and_requirements_only_until_independent_review"})
    assert q["reviewGatedUnderIssue71"] and not q["runtimeVerified"] and not q["clinicalAccepted"]
    assert q["attribution"]=="PATH_FOUND_REVIEW_REQUIRED"
    q2=one_module("M10",{"classification":"unknown_insufficient_evidence"},paths,{"implementationAuthorization":"source_recovery_and_requirements_only_until_independent_review"})
    assert q2["attribution"]=="NO_ATTRIBUTABLE_PATHS_REVIEW_REQUIRED"
    print("Source-attribution negative tests passed")

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--out",type=Path)
    p.add_argument("--self-test",action="store_true")
    args=p.parse_args()
    if args.self_test:self_test()
    else:
        report=generate()
        serial=json.dumps(report,indent=2)+"\n"
        if args.out:
            args.out.parent.mkdir(parents=True,exist_ok=True)
            args.out.write_text(serial,encoding="utf-8")
        print(json.dumps({k:v for k,v in report.items() if k!="modules"},indent=2))
