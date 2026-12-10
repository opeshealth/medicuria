#!/usr/bin/env python3
"""Reject implementation PRs that omit acceptance-register updates.

A source change needs a real change to a module acceptance matrix in the same PR:
* only registers/acceptance/modules/<fileStem>.json of a canonical module counts (not any JSON in that folder);
* a matrix whose content is the same as at the base (whitespace or key order only) does not count;
* when a changed source path names a module (an exact Mnn token in the path), that module's matrix must change.

A path that names no module can belong to any of them; the reviewer still has to check which.
"""
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE_PREFIXES = ("services/", "apps/", "packages/", "contracts/openapi/")
SOURCE_EXTS = (".java", ".go", ".py", ".ts", ".tsx", ".sql", ".yaml", ".yml", ".json", ".mjs", ".cjs")
MATRIX_PREFIX = "registers/acceptance/modules/"
# Paths outside the source folders that still name the module they test.
ATTRIBUTION_PREFIXES = SOURCE_PREFIXES + ("tests/",)

def canonical_modules():
    register = json.loads((ROOT / "registers/canonical-modules.json").read_text(encoding="utf-8"))["module_register"]
    return {m["id"]: MATRIX_PREFIX + m["fileStem"] + ".json" for m in register}

def named_modules(path, module_ids):
    """Modules whose id is an exact token of the path (m19 matches, m190 and form19 do not)."""
    lowered = path.lower()
    return {mid for mid in module_ids if re.search(r"(?<![a-z0-9])" + re.escape(mid.lower()) + r"(?![0-9])", lowered)}

def check(paths, modules=None, unchanged=()):
    """`unchanged` lists matrix paths in the diff whose parsed content equals the base version."""
    modules = canonical_modules() if modules is None else modules
    paths = list(paths)
    code = [p for p in paths if p.startswith(SOURCE_PREFIXES) and p.endswith(SOURCE_EXTS)]
    if not code:
        return []
    matrices = {p for p in paths if p in set(modules.values())}
    updated = matrices - set(unchanged)
    errors = []
    if not updated:
        errors.append("Source changes require the relevant module acceptance JSON to be updated in the same PR.")
    for p in sorted(matrices & set(unchanged)):
        errors.append(f"{p} is in the diff but its content is unchanged; a formatting-only change does not account for source changes.")
    needed = {}
    for p in paths:
        if p.startswith(ATTRIBUTION_PREFIXES) and (p in code or p.startswith("tests/")):
            for mid in named_modules(p, modules):
                needed.setdefault(mid, p)
    for mid in sorted(needed):
        if modules[mid] not in updated:
            errors.append(f"{needed[mid]} names {mid}; update {modules[mid]} in the same PR.")
    return errors

def unchanged_matrices(base, paths, modules):
    """Matrix files whose JSON content at HEAD equals the content at the merge base."""
    same = []
    merge_base = subprocess.run(["git", "merge-base", base, "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
    for p in paths:
        if p not in set(modules.values()):
            continue
        old = subprocess.run(["git", "show", f"{merge_base}:{p}"], capture_output=True)
        new = subprocess.run(["git", "show", f"HEAD:{p}"], capture_output=True)
        if old.returncode != 0 or new.returncode != 0:
            continue  # added or removed: a real change
        try:
            if json.loads(old.stdout.decode("utf-8")) == json.loads(new.stdout.decode("utf-8")):
                same.append(p)
        except ValueError:
            continue  # unreadable JSON is caught by verify_module_acceptance.py
    return same

if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: check_acceptance_pr_updates.py BASE_SHA")
    result = subprocess.run(["git", "diff", "--name-only", sys.argv[1] + "...HEAD"], capture_output=True, text=True, check=True)
    changed = result.stdout.splitlines()
    known = canonical_modules()
    errors = check(changed, known, unchanged_matrices(sys.argv[1], changed, known))
    for error in errors:
        print("ACCEPTANCE ERROR:", error, file=sys.stderr)
    if errors:
        sys.exit(1)
    print("Acceptance-source accounting passed")
