#!/usr/bin/env python3
"""Verify sourced specification extraction for every canonical module and screen.

Counts come from registers/canonical-modules.json and registers/canonical-screens.json, never from constants.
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
AUTHORITY_TEXT = "\n".join("\n".join(lines) for lines in SOURCE_LINES.values())
MODULE_RE = re.compile(r"^M\d{2}$")
# A screen that was added to the canonical register after the authority documents were written has nothing
# to quote. Its two screen items are then recorded as pending, never as extracted. The marker is only
# accepted for a canonical screen whose id appears nowhere in the authority documents.
SCREEN_REGISTER = "registers/canonical-screens.json"
PENDING = "pending_not_in_authority_documents"
PENDING_TEXT = "NOT YET EXTRACTED"
PENDING_KINDS = {"-FIELDS": "screen_fields", "-ACTION": "screen_primary_action"}
PLATFORM_CATEGORIES = ("architectureTestCases", "uxAcceptanceGates", "crossModuleJourneys", "printOutputs", "hazards")

def get(path):
    return json.loads(path.read_text(encoding="utf-8"))

def in_authority(screen_id):
    return re.search(r"(?<![A-Za-z0-9])" + re.escape(screen_id) + r"(?![A-Za-z0-9])", AUTHORITY_TEXT) is not None

def is_pending(r):
    src = r.get("source") or {}
    return r.get("extraction") == PENDING or src.get("path") == SCREEN_REGISTER

def errors_for_pending(r, module, module_screens):
    """A pending item may only stand in for a screen the authority documents do not describe."""
    errors = []
    rid = r.get("id")
    src = r.get("source") or {}
    sid = r.get("screenId")
    if r.get("extraction") != PENDING or src.get("path") != SCREEN_REGISTER:
        errors.append(f"{module}:{rid}: a pending item needs both the pending marker and the screen register as its source")
    if src.get("line") is not None or src.get("verbatim") is not None:
        errors.append(f"{module}:{rid}: a pending item cannot carry a quoted source line")
    if sid not in module_screens:
        errors.append(f"{module}:{rid}: pending item names a screen that is not a canonical screen of this module")
    elif in_authority(sid):
        errors.append(f"{module}:{rid}: {sid} is described in the authority documents and must be extracted with its source line")
    suffix = next((s for s in PENDING_KINDS if isinstance(rid, str) and rid == f"{sid}{s}"), None)
    if suffix is None or r.get("kind") != PENDING_KINDS[suffix]:
        errors.append(f"{module}:{rid}: only the screen fields and primary action items may be pending")
    if PENDING_TEXT not in str(r.get("description", "")):
        errors.append(f"{module}:{rid}: a pending item must say {PENDING_TEXT} in its description")
    if r.get("status") != "unverified" or r.get("evidence") != []:
        errors.append(f"{module}:{rid}: extraction cannot certify evidence; return to unverified and use canonical acceptance matrix")
    return errors

def errors_for_requirement(r, module, module_screens=()):
    if is_pending(r):
        return errors_for_pending(r, module, set(module_screens))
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

def audit(root=ROOT):
    errs = []
    specs = root / "registers/acceptance/specifications"
    mods = get(root / "registers/canonical-modules.json")["module_register"]
    screens = get(root / "registers/canonical-screens.json")["screen_register"]
    platform = get(specs / "platform.json")
    status = get(specs / "status.json")
    module_ids = [x["id"] for x in mods]
    screen_ids = [x["id"] for x in screens]
    if not module_ids or len(set(module_ids)) != len(module_ids):
        errs.append("canonical module ids are empty or not unique")
    if not screen_ids or len(set(screen_ids)) != len(screen_ids):
        errs.append("canonical screen ids are empty or not unique")
    module_screen_ids = [x["id"] for x in screens if x["module"] != "SHARED"]
    if any(x["module"] != "SHARED" and x["module"] not in module_ids for x in screens):
        errs.append("a canonical screen belongs to an unknown module")
    if set(module_ids) != set(status["modules"]):
        errs.append("status module ID mismatch")
    total=0
    all_screens=[]
    pending=[]
    for m in mods:
        mid=m["id"]
        x=get(specs / (m["fileStem"]+".json"))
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
        for q in reqs: errs.extend(errors_for_requirement(q,mid,expected))
        module_pending=sorted({q.get("screenId") for q in reqs if is_pending(q) and q.get("screenId")})
        pending.extend(module_pending)
        if x.get("humanWholeSpecReview")!="pending" or x.get("releaseAcceptance")!="not_accepted":
            errs.append(f"{mid}: automated extraction cannot declare whole-spec approval")
        if x.get("requirementsCount")!=len(reqs):
            errs.append(f"{mid}: stale requirement count")
        if x.get("screensPendingExtraction",[])!=module_pending:
            errs.append(f"{mid}: screensPendingExtraction does not list exactly the screens with pending items")
        st=status["modules"].get(mid,{})
        if st.get("requirements")!=len(reqs) or st.get("screens")!=len(expected):
            errs.append(f"{mid}: stale spec extraction status")
        all_screens.extend(x.get("screenIds",[]))
        total+=len(reqs)
    if sorted(all_screens)!=sorted(module_screen_ids):
        errs.append(f"all module screens must cover exactly the {len(module_screen_ids)} canonical module screen IDs")
    if status.get("totalModuleScreens")!=len(module_screen_ids) or status.get("totalCanonicalScreens")!=len(screen_ids):
        errs.append("stale screen totals in extraction status")
    if status.get("screensPendingExtraction",[])!=sorted(pending):
        errs.append("extraction status does not list exactly the screens that are pending extraction")
    categories={"architectureTestCases":20,"uxAcceptanceGates":10,"crossModuleJourneys":14,"printOutputs":18,"hazards":10}
    for category, expected in categories.items():
        rows=platform.get(category,[])
        if len(rows)!=expected: errs.append(f"platform {category} expected {expected}; saw {len(rows)}")
        for item in rows: errs.extend(errors_for_requirement(item,category))
    if status.get("platformRequirements")!=sum(len(platform.get(c,[])) for c in PLATFORM_CATEGORIES):
        errs.append("stale platform requirement count in extraction status")
    if status.get("totalModuleRequirements")!=total:
        errs.append("stale platform extraction requirement count")
    if status.get("fullSpecHumanAcceptedModules")!=0 or status.get("productionAcceptedModules")!=0:
        errs.append("extraction cannot assert human clinical acceptance")
    return errs, {"modules":len(mods),"moduleScreenRequirements":len(module_screen_ids),"canonicalScreens":len(screen_ids),"screensPendingExtraction":len(pending),"specItems":total,"platformItems":sum(categories.values()),"independentAcceptance":"PENDING"}

if __name__=="__main__":
    errors,summary=audit()
    print(json.dumps({"summary":summary,"errors":errors},indent=2))
    if errors: sys.exit(1)
