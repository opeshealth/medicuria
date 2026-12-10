#!/usr/bin/env python3
"""Bring the acceptance and specification registers in line with the canonical screen register.

  sync_acceptance_screens.py --check   exit 1 and list what is out of step (changes nothing)
  sync_acceptance_screens.py --write   add what is missing

For a canonical screen that the authority documents do not describe (it was added to the register after
they were written) this adds entries that say so: status "unverified", no evidence, and a description that
reads NOT YET EXTRACTED. It never writes a quote, never marks anything verified, reviewed or accepted, and
never touches an existing requirement. A missing screen that the authority documents DO describe is
reported and left alone: that one needs a real extraction with its source line.

After --write run: python tools/refresh_acceptance_status.py --write
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from verify_spec_extraction import PENDING, PENDING_KINDS, PENDING_TEXT, PLATFORM_CATEGORIES, SCREEN_REGISTER, in_authority, is_pending  # noqa: E402

LABELS = {"-FIELDS": "its fields have", "-ACTION": "its primary action has"}
NEXT_ACTION = "Extract and review the screens listed in screensPendingExtraction (added to the canonical register after the baseline specification)"


def read(root, path):
    return json.loads((root / path).read_text(encoding="utf-8"))


def pending_description(screen, suffix):
    return (f"{screen['name']}: {PENDING_TEXT}. This screen was added to {SCREEN_REGISTER} after the authority documents "
            f"were written and they do not describe it; {LABELS[suffix]} not been extracted from an approved source or reviewed.")


def insert_after_last(items, new, belongs):
    """Insert `new` after the last item for which belongs(item) is true (at the end when there is none)."""
    at = max((i for i, item in enumerate(items) if belongs(item)), default=len(items) - 1) + 1
    items[at:at] = new


def sync(root=ROOT):
    """Return ({path: document}, [what changed], [problems that need a person])."""
    out, notes, problems = {}, [], []
    modules = read(root, "registers/canonical-modules.json")["module_register"]
    screens = read(root, "registers/canonical-screens.json")["screen_register"]
    module_ids = [m["id"] for m in modules]
    module_screens = [s for s in screens if s["module"] != "SHARED"]
    status_path = "registers/acceptance/specifications/status.json"
    status = read(root, status_path)
    before_status = json.dumps(status, sort_keys=True)
    all_pending, total = [], 0
    for m in modules:
        mid, stem = m["id"], m["fileStem"]
        expected = [s for s in screens if s["module"] == mid]
        spec_path = f"registers/acceptance/specifications/{stem}.json"
        ledger_path = f"registers/acceptance/modules/{stem}.json"
        spec, ledger = read(root, spec_path), read(root, ledger_path)
        before = json.dumps([spec, ledger], sort_keys=True)
        spec_ids = {r.get("id") for r in spec["requirements"]}
        ledger_ids = {r.get("id") for r in ledger["requirements"]}
        for s in expected:
            sid = s["id"]
            described = in_authority(sid)
            if sid not in ledger_ids:
                if described:
                    problems.append(f"{mid}: {sid} has no screen requirement but the authority documents describe it; seed it by hand")
                else:
                    insert_after_last(ledger["requirements"], [{
                        "id": sid, "type": "screen",
                        "description": f"{s['name']}: inputs [{s['data_input_groups']}]; primary action [{s['primary_action']}]. Added after the baseline specification; not yet extracted from an authority document or reviewed.",
                        "status": "unverified", "evidence": [], "source": SCREEN_REGISTER, "screenId": sid}],
                        lambda r: r.get("type") == "screen")
                    notes.append(f"{ledger_path}: added unverified screen requirement {sid}")
            for suffix, kind in PENDING_KINDS.items():
                rid = sid + suffix
                if rid in spec_ids and rid in ledger_ids:
                    continue
                if described:
                    problems.append(f"{mid}: {rid} is missing but the authority documents describe {sid}; extract it with its source line")
                    continue
                text = pending_description(s, suffix)
                if rid not in spec_ids:
                    insert_after_last(spec["requirements"], [{
                        "id": rid, "kind": kind, "description": text,
                        "source": {"path": SCREEN_REGISTER, "line": None, "verbatim": None},
                        "status": "unverified", "evidence": [], "screenId": sid, "extraction": PENDING}],
                        lambda r: r.get("kind") in PENDING_KINDS.values())
                    notes.append(f"{spec_path}: added pending item {rid}")
                if rid not in ledger_ids:
                    insert_after_last(ledger["requirements"], [{
                        "id": rid, "type": kind, "description": text, "status": "unverified", "evidence": [],
                        "source": SCREEN_REGISTER, "sourceLine": None, "sourceVerbatim": None,
                        "specificationId": rid, "sourceDerived": True, "screenId": sid, "extraction": PENDING}],
                        lambda r: r.get("type") in PENDING_KINDS.values())
                    notes.append(f"{ledger_path}: added unverified pending item {rid}")
        have = {r.get("screenId") for r in spec["requirements"] if r.get("kind") == "screen_fields"}
        spec["screenIds"] = [s["id"] for s in expected if s["id"] in have]
        spec["requirementsCount"] = len(spec["requirements"])
        pending = sorted({r["screenId"] for r in spec["requirements"] if is_pending(r) and r.get("screenId")})
        if pending or "screensPendingExtraction" in spec:
            spec["screensPendingExtraction"] = pending
        ledger["canonicalScreenIds"] = [s["id"] for s in expected]
        cross = ledger.setdefault("extractedSpecCrosswalk", {})
        cross["specification"] = spec_path
        cross["extractedItems"] = len(spec["requirements"])
        n_pending = sum(1 for r in spec["requirements"] if is_pending(r))
        if n_pending or "pendingExtractionItems" in cross:
            cross["pendingExtractionItems"] = n_pending
        if json.dumps([spec, ledger], sort_keys=True) != before:
            out[spec_path], out[ledger_path] = spec, ledger
        row = status["modules"].setdefault(mid, {"verified": 0, "wholeSpecReview": "pending"})
        row["requirements"], row["screens"] = len(spec["requirements"]), len(expected)
        all_pending.extend(pending)
        total += len(spec["requirements"])
    platform_spec = read(root, "registers/acceptance/specifications/platform.json")
    status["totalModuleRequirements"] = total
    status["platformRequirements"] = sum(len(platform_spec.get(c, [])) for c in PLATFORM_CATEGORIES)
    status["totalModuleScreens"] = len(module_screens)
    status["totalCanonicalScreens"] = len(screens)
    if all_pending or "screensPendingExtraction" in status:
        status["screensPendingExtraction"] = sorted(all_pending)
        if NEXT_ACTION not in status.setdefault("nextActions", []):
            status["nextActions"].append(NEXT_ACTION)
    if json.dumps(status, sort_keys=True) != before_status:
        out[status_path] = status
        notes.append(f"{status_path}: totals now {len(screens)} screens, {len(module_screens)} module screens, {total} module items, {len(all_pending)} screens pending extraction")
    platform_path = "registers/acceptance/platform.json"
    platform = read(root, platform_path)
    derived = {"moduleCount": len(module_ids), "canonicalScreenCount": len(screens), "moduleScreenCount": len(module_screens), "sharedScreenCount": len(screens) - len(module_screens)}
    if any(platform.get(k) != v for k, v in derived.items()):
        platform.update(derived)
        out[platform_path] = platform
        notes.append(f"{platform_path}: recorded counts now {derived}")
    matrix_path = "registers/screen-status-matrix.json"
    matrix = read(root, matrix_path)
    implemented = sum(1 for x in matrix["items"] if x["implemented"])
    head, sep, tail = matrix["status"].partition(" workstations source-integrated")
    if sep and head != str(implemented):
        matrix["status"] = f"{implemented}{sep}{tail}"
        out[matrix_path] = matrix
        notes.append(f"{matrix_path}: status text now counts {implemented} source-integrated workstations")
    return out, notes, problems


def main(argv):
    if argv not in (["--check"], ["--write"]):
        print(__doc__)
        return 2
    out, notes, problems = sync()
    for line in notes + ["NEEDS A PERSON: " + p for p in problems]:
        print(line)
    if argv == ["--write"]:
        for path, document in out.items():
            (ROOT / path).write_text(json.dumps(document, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"{len(out)} file(s) written; now run: python tools/refresh_acceptance_status.py --write")
        return 1 if problems else 0
    if out or problems:
        print(f"{len(out)} file(s) out of step with the canonical screen register")
        return 1
    print("acceptance and specification registers are in step with the canonical screen register")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
