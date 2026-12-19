"""Drawing 15: write the server's catalogue of drawn register steps from the drawing's register spec.

Reads apps/web/lib/identity-and-access/admin-it/spec.ts (generated from docs/drawings/15-administration-it.html) and writes
services/operations-core/src/main/resources/admin-register-catalogue.json, which AdminStepStore loads. The server, not the web app,
decides which step may start from which state, whether a reason is required and which drawn fields a step keeps.
Run: python tools/build_admin_register_catalogue.py   (--check fails when the written file is out of date)
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
SPEC = ROOT / "apps/web/lib/identity-and-access/admin-it/spec.ts"
OUT = ROOT / "services/operations-core/src/main/resources/admin-register-catalogue.json"


def catalogue():
    text = SPEC.read_text(encoding="utf-8")
    out = {}
    for m in re.finditer(r'\n  ([a-z]+):(\{"key":.*\}),?(?=\r?\n)', text):
        d = json.loads(m.group(2))
        steps = {}
        for a in d["acts"]:
            steps[a["id"]] = {"from": a["from"], "to": a["to"], "reason": bool(a.get("reason")),
                              "fields": [f["k"] for f in a.get("fields", [])], "second": bool(a.get("second"))}
        out[m.group(1)] = {"start": d["start"], "create": [f["k"] for f in d["f"]] if d.get("create") else None, "steps": steps}
    return out


def main():
    body = json.dumps(catalogue(), indent=1, sort_keys=True, ensure_ascii=False) + "\n"
    if "--check" in sys.argv:
        if not OUT.exists() or OUT.read_text(encoding="utf-8") != body:
            print("FAIL admin-register-catalogue.json is out of date: run python tools/build_admin_register_catalogue.py")
            return 1
        print("PASS admin register catalogue")
        return 0
    OUT.write_text(body, encoding="utf-8", newline="\n")
    print("wrote", OUT.relative_to(ROOT), len(json.loads(body)), "registers")
    return 0


if __name__ == "__main__":
    sys.exit(main())
