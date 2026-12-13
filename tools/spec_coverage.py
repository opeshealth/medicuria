#!/usr/bin/env python3
"""Prove that no requirement or screen is lost from the Medicuria specification.

Every requirement ID in registers/acceptance/specifications/*.json and every screen
in registers/canonical-screens.json must appear in exactly one file under
docs/spec/05-modules/*.md, or in the "Dropped, with reason" list of
docs/spec/archive-map.md. Acceptance item IDs of registers/acceptance/modules/*.json
are checked the same way.

Requirements without an ID (plain-text process rules) are numbered in register order
as <FILE-STEM-IN-CAPITALS>-NN, for example DISPATCH-01.

Run from the repository root (standard library only):
    python tools/spec_coverage.py [DOCS_ROOT]
DOCS_ROOT defaults to "." and is the folder that contains docs/spec/.
Exit code 0 when everything is covered exactly once, 1 otherwise.
"""
import glob
import json
import os
import re
import sys

TOKEN = re.compile(r"[A-Za-z0-9_-]+")


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def requirement_ids():
    ids = {}
    for path in sorted(glob.glob(os.path.join("registers", "acceptance", "specifications", "*.json"))):
        stem = os.path.splitext(os.path.basename(path))[0]
        data = load(path)
        for key, value in data.items():
            if not isinstance(value, list):
                continue
            text_no = 0
            for item in value:
                if isinstance(item, dict) and "id" in item and "description" in item:
                    ids[item["id"]] = path
                elif isinstance(item, str) and key == "requirements":
                    text_no += 1
                    ids["%s-%02d" % (stem.upper(), text_no)] = path
    return ids


def screen_ids():
    return {s["id"]: "registers/canonical-screens.json" for s in load(os.path.join("registers", "canonical-screens.json"))["screens"]}


def acceptance_ids():
    ids = {}
    for path in sorted(glob.glob(os.path.join("registers", "acceptance", "modules", "*.json"))):
        for item in load(path).get("requirements", []):
            ids[item["id"]] = path
    return ids


def read_tokens(path, section=None):
    with open(path, encoding="utf-8") as f:
        text = f.read()
    if section is not None:
        start = text.find(section)
        if start < 0:
            return set()
        rest = text[start + len(section):]
        nxt = re.search(r"^## ", rest, re.M)
        text = rest[: nxt.start()] if nxt else rest
    return set(TOKEN.findall(text))


def check(name, ids, module_tokens, dropped_tokens):
    missing, multiple = [], []
    for i in sorted(ids):
        homes = [p for p, toks in module_tokens.items() if i in toks]
        if i in dropped_tokens:
            homes.append("archive-map.md (dropped)")
        if not homes:
            missing.append(i)
        elif len(homes) > 1:
            multiple.append((i, homes))
    ok = not missing and not multiple
    print("%-26s %5d IDs  missing %4d  in more than one place %4d  %s" % (name, len(ids), len(missing), len(multiple), "PASS" if ok else "FAIL"))
    for i in missing[:40]:
        print("   missing:", i, "(" + ids[i] + ")")
    for i, homes in multiple[:40]:
        print("   duplicate:", i, "->", ", ".join(os.path.basename(h) for h in homes))
    return ok


def main():
    root = sys.argv[1] if len(sys.argv) > 1 else "."
    spec = os.path.join(root, "docs", "spec")
    module_files = sorted(glob.glob(os.path.join(spec, "05-modules", "*.md")))
    archive = os.path.join(spec, "archive-map.md")
    if not module_files:
        print("No module files under", os.path.join(spec, "05-modules"))
        return 1
    module_tokens = {p: read_tokens(p) for p in module_files}
    dropped = read_tokens(archive, "## Dropped, with reason") if os.path.exists(archive) else set()
    print("Module files:", len(module_files), "| dropped list:", "found" if dropped else "not found")
    results = [
        check("Specification requirements", requirement_ids(), module_tokens, dropped),
        check("Screens", screen_ids(), module_tokens, dropped),
        check("Acceptance items", acceptance_ids(), module_tokens, dropped),
    ]
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
