#!/usr/bin/env python3
"""Derive 40 module readiness records from evidence; no inferred pass or approval."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from verify_module_acceptance import validate_item

def read(path):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))

def build():
    status = read("registers/acceptance/status.json")
    names = [m["id"] for m in read("registers/canonical-modules.json")["module_register"]]
    derived = []
    errors = []
    for mid in names:
        m = read(f"registers/acceptance/modules/{mid}.json")
        seen = set()
        verified = sum(validate_item(it, seen, errors, mid) for it in m["requirements"])
        count = len(m["requirements"])
        derived.append({"id":mid, "verifiedRequirements":verified, "trackedRequirements":count, "verifiedPercent":round(100 * verified / count, 2) if count else 0, "coverageComplete":m["coverageComplete"], "engineeringAccepted":m["engineeringAccepted"], "productionAuthorized":m["productionAuthorized"]})
    if errors:
        raise ValueError("\n".join(errors))
    status["modules"] = derived
    status["fullyEngineeringAccepted"] = sum(int(m["engineeringAccepted"]) for m in derived)
    status["clinicallyProductionAuthorized"] = sum(int(m["productionAuthorized"]) for m in derived)
    status["completeSpecAudited"] = sum(int(m["coverageComplete"]) for m in derived)
    return status

if __name__ == "__main__":
    result = build()
    file = ROOT / "registers/acceptance/status.json"
    if "--write" in sys.argv:
        file.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
        print("Acceptance status refreshed from module evidence")
    elif "--check" in sys.argv:
        existing = read("registers/acceptance/status.json")
        for key in ("modules", "fullyEngineeringAccepted", "clinicallyProductionAuthorized", "completeSpecAudited"):
            if existing.get(key) != result.get(key):
                sys.exit("Stale status: run python3 tools/refresh_acceptance_status.py --write")
        print("Acceptance status consistent")
    else:
        print(json.dumps(result, indent=2))
