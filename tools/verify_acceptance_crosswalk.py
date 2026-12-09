#!/usr/bin/env python3
"""Check 40-module/72-platform extracted requirements are present in canonical acceptance ledgers.

This checks IDs, content and citations; it does not claim any module is implemented or clinically reviewed.
"""
import argparse
import json
import sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]

def read(path):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))

def check_spec_pair(extracted, tracked, prefix):
    failures=[]
    index={}
    for item in tracked:
        if item.get("id") in index:
            failures.append(f"{prefix}: duplicate acceptance id {item.get('id')}")
        index[item.get("id")]=item
    for source in extracted:
        item=index.get(source["id"])
        if item is None:
            failures.append(f"{prefix}: missing extracted requirement {source['id']}")
            continue
        s=source["source"]
        if item.get("description")!=source["description"]:
            failures.append(f"{prefix}:{source['id']}: changed description not reflected in source")
        if item.get("source")!=s["path"] or item.get("sourceLine")!=s["line"] or item.get("sourceVerbatim")!=s["verbatim"]:
            failures.append(f"{prefix}:{source['id']}: source citation differs from canonical specification")
        if not item.get("sourceDerived") or item.get("type")!=source["kind"]:
            failures.append(f"{prefix}:{source['id']}: missing source-derived attribution")
    return failures

def audit():
    errors=[]
    stems={m["id"]:m["fileStem"] for m in read("registers/canonical-modules.json")["module_register"]}
    if len(stems)!=40:
        errors.append("canonical module inventory not 40")
    for mid, stem in stems.items():
        spec=read(f"registers/acceptance/specifications/{stem}.json")
        ledger=read(f"registers/acceptance/modules/{stem}.json")
        errors.extend(check_spec_pair(spec["requirements"],ledger["requirements"],mid))
        cross=ledger.get("extractedSpecCrosswalk",{})
        if cross.get("specification")!=f"registers/acceptance/specifications/{stem}.json" or cross.get("extractedItems")!=len(spec["requirements"]):
            errors.append(f"{mid}: missing or stale crosswalk summary")
        if ledger.get("engineeringAccepted") and (not ledger.get("coverageComplete") or ledger.get("missingFullSpecExtraction")):
            errors.append(f"{mid}: cannot accept before full-spec review")
    s=read("registers/acceptance/specifications/platform.json")
    allitems=[q for category in ("architectureTestCases","uxAcceptanceGates","crossModuleJourneys","printOutputs","hazards") for q in s[category]]
    p=read("registers/acceptance/platform.json")
    errors.extend(check_spec_pair(allitems,p.get("requirements",[]),"PLATFORM"))
    if p.get("platformSignoff")!="not_accepted" or p.get("hospitalProductionRelease")!="DENIED":
        errors.append("Platform clinical release must remain denied")
    status=read("registers/acceptance/status.json")
    if status.get("totalTrackedAcceptanceItems")!=sum(m["trackedRequirements"] for m in status["modules"])+len(p["requirements"])+12:
        errors.append("Total accounting does not reconcile with 40 modules, 72 platform items and 12 shared screens")
    return errors,{"modules":len(stems),"extractedModuleItems":sum(len(read(f"registers/acceptance/specifications/{stem}.json")["requirements"]) for stem in stems.values()),"platformItems":len(allitems),"trackedAll":status.get("totalTrackedAcceptanceItems"),"releaseAuthorized":False}

def self_test():
    src={"id":"M01-TEST","kind":"screen_fields","description":"required","source":{"path":"spec.md","line":10,"verbatim":"source"}}
    got={"id":"M01-TEST","type":"screen_fields","description":"required","source":"spec.md","sourceLine":10,"sourceVerbatim":"source","sourceDerived":True}
    assert not check_spec_pair([src],[got],"M01")
    assert any("missing extracted" in s for s in check_spec_pair([src],[],"M01"))
    assert any("source citation" in s for s in check_spec_pair([src],[{**got,"sourceLine":11}],"M01"))
    print("Source crosswalk negative tests passed")

if __name__=="__main__":
    cli=argparse.ArgumentParser()
    cli.add_argument("--self-test",action="store_true")
    opt=cli.parse_args()
    if opt.self_test:self_test()
    else:
        errors,summary=audit()
        print(json.dumps({"summary":summary,"errors":errors},indent=2))
        if errors:sys.exit(1)
