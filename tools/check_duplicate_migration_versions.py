#!/usr/bin/env python3
"""Fail when a service migration directory holds two files with the same version prefix.

Scans services/*/db/migration (V-prefixed) and services/*/db/runtime-authority (R-prefixed).
Gaps in numbering are reported informationally only (reserved per-module ranges are legitimate).

KNOWN_DUPLICATES is an explicit, minimal allow-list. Each entry must still exist exactly as
described; if the duplicate is resolved (renamed) the entry is STALE and the check fails so the
allow-list entry is removed. Any other duplicate fails.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PREFIX = re.compile(r'^([VR])(\d+)__')

# Issue #175: M29 (other worker) was asked to renumber its V030. Remove this entry once renamed.
KNOWN_DUPLICATES = {
    ('operations-core', 'V030'): frozenset({
        'V030__m23_safety_holds.sql',
        'V030__m29_publication_effective_dating_immutability.sql',
    }),
}


def scan(root: Path):
    """Return (duplicates {(service, 'V030'): set(files)}, gaps [(service, dir, 'V001->V026')])."""
    dups, gaps = {}, []
    for sub in ('migration', 'runtime-authority'):
        for d in sorted(root.glob(f'services/*/db/{sub}')):
            if not d.is_dir():
                continue
            service = d.parent.parent.name
            by_ver, nums = {}, {}
            for f in sorted(d.iterdir()):
                m = PREFIX.match(f.name)
                if f.is_file() and m:
                    key = f'{m.group(1)}{m.group(2).zfill(3)}'
                    by_ver.setdefault(key, set()).add(f.name)
                    nums.setdefault(m.group(1), set()).add(int(m.group(2)))
            for key, files in by_ver.items():
                if len(files) > 1:
                    dups[(service, key)] = files
            for letter, s in nums.items():
                ordered = sorted(s)
                for a, b in zip(ordered, ordered[1:]):
                    if b - a > 1:
                        gaps.append((service, sub, f'{letter}{a:03d}->{letter}{b:03d}'))
    return dups, gaps


def evaluate(root: Path, allow=KNOWN_DUPLICATES):
    dups, gaps = scan(root)
    errors = []
    for key, files in sorted(dups.items()):
        if key in allow:
            if frozenset(files) != allow[key]:
                errors.append(f'allow-listed duplicate {key} changed: found {sorted(files)}, expected {sorted(allow[key])}')
        else:
            errors.append(f'duplicate migration version {key[1]} in {key[0]}: {sorted(files)}')
    for key in sorted(allow):
        if key not in dups:
            errors.append(f'STALE allow-list entry {key}: duplicate no longer exists; remove it from KNOWN_DUPLICATES')
    return errors, gaps


def main() -> int:
    errors, gaps = evaluate(ROOT)
    for service, sub, g in gaps:
        print(f'info: {service}/{sub} version gap {g} (informational)')
    for e in errors:
        print(f'ERROR: {e}')
    if errors:
        return 1
    print('migration version prefixes: no unexpected duplicates')
    return 0


if __name__ == '__main__':
    sys.exit(main())
