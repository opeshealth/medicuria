#!/usr/bin/env python3
"""Fail if any `uses:` in .github/workflows is not pinned to a full 40-hex commit SHA with a trailing `# vX.Y.Z` comment.
Local actions (`./...`) are exempt. Exit 0 ok, 1 violations."""
import re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
USES = re.compile(r"^\s*-?\s*uses:\s*(?P<ref>[^\s#]+)\s*(?P<comment>#.*)?$")
GOOD = re.compile(r"^[\w.-]+/[\w./-]+@[0-9a-f]{40}$")
VER = re.compile(r"^#\s*v\d+(\.\d+){1,2}\b")


def check(workflows_dir=None):
    d = Path(workflows_dir) if workflows_dir else ROOT / ".github/workflows"
    bad, total = [], 0
    for wf in sorted(list(d.glob("*.yml")) + list(d.glob("*.yaml"))):
        for i, line in enumerate(wf.read_text(encoding="utf-8", errors="ignore").splitlines(), 1):
            m = USES.match(line)
            if not m or m.group("ref").startswith("./"):
                continue
            total += 1
            if not GOOD.match(m.group("ref")):
                bad.append(f"{wf.name}:{i}: not pinned to a full commit SHA: {m.group('ref')}")
            elif not VER.match(m.group("comment") or ""):
                bad.append(f"{wf.name}:{i}: missing trailing '# vX.Y.Z' comment: {m.group('ref')}")
    return total, bad


if __name__ == "__main__":
    total, bad = check(sys.argv[1] if len(sys.argv) > 1 else None)
    for b in bad:
        print(b)
    print(f"{total} action references checked, {len(bad)} violations")
    sys.exit(1 if bad else 0)
