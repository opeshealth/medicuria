#!/usr/bin/env python3
"""Verify sourced specification extraction across all 40 modules and 261 screens.

Does not execute API, database, browser or clinical verification tests.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPECS = ROOT / "registers/acceptance/specifications"
AUTHORITY = {
    "docs/authority/MEDICURIA_Platform_Architecture_v2.1.md",
    "docs/authority/MEDICURIA_UIUX_Master_v1.1.md",
}
SOURCE_LINES = {p: (ROOT / p).read_text(encoding="utf-8").splitlines() for p in AUTHORITY}
MODULE_RE = re.compile(r"^M\d{2}$")

def get(path):
    return json.loads(path.read_text(encoding="utf-8"))

def errors_for_requirement(r, module):
    errors = []
    rid = r.get("id")
    src = r.get("source") or {}
    path, line, verbatim = src.get("path"), src.get("line"), src.get("verbatim")
    if not isinstance(rid, str) or not rid:
        errors.append(f"{module}: requirement missing id")
    if path not in SOURCE_LINES:
        errors.append(f"{module}:{rid}: unapproved source {path}")
    elif not isinstance(line, int) or not 1 <= line <= len(SOURCE_LINES[path]):
        errors.append(f"{module}:{rid}: invalid source line {line}")
    elif SOURCE_LINES[path][line-1].strip() != verbatim:
        errors.append(f"{module}:{rid}: source drift or fabricated quote at {path}:{line}")
    if not str(r.get("description","")).strip():
        errors.append(f"{module}:{rid}: missing description")
    if r.get("status") != "unverified" or r.get("evidence") != []:
        errors.append(f"{module}:{rid}: extraction cannot certify evidence; return to unverified and use canonical acceptance matrix")
    return errors

def audit():
    errs = []
    mods = get(ROOT / "registers/canonical-modules.json")["module_register"]
    screens = get(ROOT / "registers/canonical-screens.json")["screen_register"]
    platform = get(SPECS / "platform.json")
    status = get(SPECS / "status.json")
    if len(mods)!=40 or len({x["id"] for x in mods})!=40:
        errs.append("canonical 40 modules changed")
    if len(screens)!=261 or len({x["id"] for x in screens})!=261:
        errs.append("canonical 261 screens changed")
    if set(x["id"] for x in mods) != set(status["modules"]):
        errs.append("status module ID mismatch")
    total=0
    all_screens=[]
    for m in mods:
        mid=m["id"]
        x=get(SPECS / (m["fileStem"]+".json"))
        reqs=x.get("requirements",[])
        ids=[q.get("id") for q in reqs]
        if len(ids)!=len(set(ids)): errs.append(f"{mid}: duplicate extracted requirement IDs")
        if x.get("moduleId")!=mid: errs.append(f"{mid}: wrong module ID")
        expected=[s["id"] for s in screens if s["module"]==mid]
        if set(x.get("screenIds",[]))!=set(expected) or len(x.get("screenIds",[]))!=len(expected):
            errs.append(f"{mid}: canonical screens missing or duplicated")
        for sid in expected:
            if sid+"-FIELDS" not in ids or sid+"-ACTION" not in ids:
                errs.append(f"{mid}: missing field/action extraction for {sid}")
        for suffix in ("SPEC-LIFECYCLE","UX-PERSONAS","UX-WORKFLOW"):
            if mid+"-"+suffix not in ids:
                errs.append(f"{mid}: missing explicit module spec {suffix}")
        for i in range(1,11):
            if f"{mid}-UX{i:02d}" not in ids:
                errs.append(f"{mid}: missing UX gate UX{i:02d}")
        for q in reqs: errs.extend(errors_for_requirement(q,mid))
        if x.get("humanWholeSpecReview")!="pending" or x.get("releaseAcceptance")!="not_accepted":
            errs.append(f"{mid}: automated extraction cannot declare whole-spec approval")
        if x.get("requirementsCount")!=len(reqs):
            errs.append(f"{mid}: stale requirement count")
        st=status["modules"].get(mid,{})
        if st.get("requirements")!=len(reqs) or st.get("screens")!=len(expected):
            errs.append(f"{mid}: stale spec extraction status")
        all_screens.extend(x.get("screenIds",[]))
        total+=len(reqs)
    if len(all_screens)!=249 or len(set(all_screens))!=249:
        errs.append("all module screens must cover exactly 249 unique IDs")
    categories={"architectureTestCases":20,"uxAcceptanceGates":10,"crossModuleJourneys":14,"printOutputs":18,"hazards":10}
    for category, expected in categories.items():
        rows=platform.get(category,[])
        if len(rows)!=expected: errs.append(f"platform {category} expected {expected}; saw {len(rows)}")
        for item in rows: errs.extend(errors_for_requirement(item,category))
    if status.get("totalModuleRequirements")!=total:
        errs.append("stale platform extraction requirement count")
    if status.get("fullSpecHumanAcceptedModules")!=0 or status.get("productionAcceptedModules")!=0:
        errs.append("extraction cannot assert human clinical acceptance")
    return errs, {"modules":len(mods),"moduleScreenRequirements":249,"specItems":total,"platformItems":sum(categories.values()),"independentAcceptance":"PENDING"}

if __name__=="__main__":
    errors,summary=audit()
    print(json.dumps({"summary":summary,"errors":errors},indent=2))
    if errors: sys.exit(1)
