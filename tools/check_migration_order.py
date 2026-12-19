#!/usr/bin/env python3
"""Check database migration numbering for every service.

Rules (AGENTS.md section 3, and the migrator refuses out-of-order files on live):
1. No two migrations of the same kind (V or R) in one service share a version number.
2. A migration that is new compared with origin/main has a version above the
   highest version of that kind already on main for that service.
3. A migration already on main is never edited, unless it is listed with a reason
   in registers/migration-edit-allowlist.json.

Folders checked: services/*/db/migration (V files) and services/*/db/runtime-authority (R files).
Rules 2 and 3 need git and origin/main; without them they are skipped with a note.
Usage: python tools/check_migration_order.py [--base origin/main] [--working-tree]
--working-tree also counts uncommitted and untracked files as new (useful locally).
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ALLOWLIST = ROOT / "registers" / "migration-edit-allowlist.json"
FOLDERS = {"migration": "V", "runtime-authority": "R"}
NAME = re.compile(r"^([VR])(\d+(?:[._]\d+)*)__.+\.sql$")


def version_key(text: str) -> tuple[int, ...]:
    return tuple(int(p) for p in re.split(r"[._]", text))


def parse(rel: str):
    """Return (service, kind, version tuple, version text) for a migration path, else None."""
    parts = rel.replace("\\", "/").split("/")
    if len(parts) != 5 or parts[0] != "services" or parts[2] != "db" or parts[3] not in FOLDERS:
        return None
    m = NAME.match(parts[4])
    if not m or m.group(1) != FOLDERS[parts[3]]:
        return None
    return parts[1], m.group(1), version_key(m.group(2)), m.group(2)


def git(*args: str):
    try:
        r = subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, check=False)
    except OSError:
        return None
    return r.stdout if r.returncode == 0 else None


def main() -> int:
    base = "origin/main"
    if "--base" in sys.argv:
        base = sys.argv[sys.argv.index("--base") + 1]
    working = "--working-tree" in sys.argv
    errors: list[str] = []
    notes: list[str] = []

    # Rule 1: duplicates in the current tree.
    seen: dict[tuple[str, str, tuple[int, ...]], list[str]] = defaultdict(list)
    count = 0
    for folder, kind in FOLDERS.items():
        for f in sorted(ROOT.glob(f"services/*/db/{folder}/*.sql")):
            rel = f.relative_to(ROOT).as_posix()
            p = parse(rel)
            if p is None:
                errors.append(f"{rel}: name does not match {kind}<number>__<description>.sql")
                continue
            count += 1
            seen[(p[0], p[1], p[2])].append(rel)
    for (svc, kind, _), files in sorted(seen.items()):
        if len(files) > 1:
            errors.append(f"duplicate {kind} version in {svc}: " + ", ".join(Path(x).name for x in files))

    # Rules 2 and 3 need the base branch.
    on_main = git("ls-tree", "-r", "--name-only", base, "--", "services")
    if on_main is None:
        notes.append(f"{base} not available: order and edit checks skipped (run `git fetch origin main`).")
    else:
        highest: dict[tuple[str, str], tuple[tuple[int, ...], str]] = {}
        main_files = set()
        for rel in on_main.splitlines():
            p = parse(rel)
            if p:
                main_files.add(rel)
                k = (p[0], p[1])
                if k not in highest or p[2] > highest[k][0]:
                    highest[k] = (p[2], p[3])

        added = set((git("diff", "--name-only", "--diff-filter=A", f"{base}...HEAD", "--", "services") or "").splitlines())
        modified = set((git("diff", "--name-only", "--diff-filter=MR", f"{base}...HEAD", "--", "services") or "").splitlines())
        if working:
            added |= set((git("ls-files", "--others", "--exclude-standard", "--", "services") or "").splitlines())
            added |= set((git("diff", "--name-only", "--diff-filter=A", "HEAD", "--", "services") or "").splitlines())
            modified |= set((git("diff", "--name-only", "--diff-filter=M", "HEAD", "--", "services") or "").splitlines())
            modified |= set((git("diff", "--name-only", "--diff-filter=M", f"{base}", "--", "services") or "").splitlines())

        for rel in sorted(added):
            p = parse(rel)
            if not p or rel in main_files:
                continue
            top = highest.get((p[0], p[1]))
            if top and p[2] <= top[0]:
                errors.append(
                    f"{rel}: new {p[1]}{p[3]} is not above {p[1]}{top[1]}, the highest on {base} for {p[0]}; "
                    "renumber it above that (the live migrator refuses out-of-order files)."
                )

        allowed = {}
        if ALLOWLIST.exists():
            for entry in json.loads(ALLOWLIST.read_text(encoding="utf-8")).get("allowed", []):
                if entry.get("reason", "").strip():
                    allowed[entry["path"]] = entry["reason"]
                else:
                    errors.append(f"{ALLOWLIST.name}: entry {entry.get('path')} has no reason")
        for rel in sorted(modified):
            if rel in main_files and parse(rel) and rel not in allowed:
                errors.append(f"{rel}: merged migration was edited; add a new migration instead.")

    for n in notes:
        print(f"NOTE {n}")
    for e in errors:
        print(f"FAIL {e}")
    if errors:
        print(f"FAIL {len(errors)} problem(s) in {count} migrations")
        return 1
    print(f"PASS {count} migrations")
    return 0


if __name__ == "__main__":
    sys.exit(main())
