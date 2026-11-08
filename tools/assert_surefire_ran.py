#!/usr/bin/env python3
"""Fail when named JUnit classes did not really execute (missing report, zero tests, or any skipped test).

Usage:
  assert_surefire_ran.py <surefire-reports-dir> [--required FILE]... [--allow FILE] [ClassSimpleName ...]

PostgreSQL integration tests self-skip via Assumptions when an env var is absent; a skipped run reports
green. CI lanes that are supposed to run a class call this after `mvn test` so a silent skip becomes a failure.

--required FILE  list of class simple names, one per line ('#' starts a comment).
--allow FILE     documented allow-list, one `ClassSimpleName | reason` per line. A class listed there may be
                 missing/skipped (it needs something CI cannot provide); the guard then prints
                 `SKIPPED-ALLOWED: <Class> (<reason>)` instead of failing. An entry without a reason is an error.
                 An allow-listed class that is also required by the lane is only exempt from failing on skip.
"""
import argparse
import sys
import xml.etree.ElementTree as ET
from pathlib import Path


def read_names(path: Path):
    names = []
    for raw in Path(path).read_text(encoding="utf-8").splitlines():
        line = raw.split("#", 1)[0].strip()
        if line:
            names.append(line)
    return names


def read_allow(path: Path):
    allow = {}
    for raw in Path(path).read_text(encoding="utf-8").splitlines():
        line = raw.split("#", 1)[0].strip()
        if not line:
            continue
        name, sep, reason = (p.strip() for p in line.partition("|"))
        if not sep or not reason:
            raise ValueError(f"allow-list entry without a reason: {raw!r}")
        allow[name] = reason
    return allow


def check(reports: Path, names, allow=None):
    """Return the list of problems. With `allow`, allowed classes print SKIPPED-ALLOWED instead of failing."""
    allow = allow or {}
    problems = []
    for name in names:
        files = sorted(Path(reports).glob(f"TEST-*.{name}.xml"))
        why = None
        if not files:
            why = f"{name}: no surefire report found in {reports}"
        else:
            for f in files:
                root = ET.parse(f).getroot()
                tests, skipped = int(root.get("tests", 0)), int(root.get("skipped", 0))
                bad = int(root.get("failures", 0)) + int(root.get("errors", 0))
                if bad > 0:
                    problems.append(f"{name}: tests={tests} skipped={skipped} failed={bad} ({f.name})")
                elif tests == 0 or skipped > 0:
                    why = f"{name}: tests={tests} skipped={skipped} failed={bad} ({f.name})"
        if why:
            if name in allow:
                print(f"SKIPPED-ALLOWED: {name} ({allow[name]})")
            else:
                problems.append(why)
    return problems


def main(argv):
    ap = argparse.ArgumentParser()
    ap.add_argument("reports")
    ap.add_argument("classes", nargs="*")
    ap.add_argument("--required", action="append", default=[])
    ap.add_argument("--allow")
    a = ap.parse_args(argv)
    names = list(a.classes)
    for f in a.required:
        names += read_names(Path(f))
    if not names:
        sys.exit("usage: assert_surefire_ran.py <reports-dir> [--required FILE] [--allow FILE] [Class ...]")
    try:
        allow = read_allow(Path(a.allow)) if a.allow else {}
    except ValueError as e:
        sys.exit(str(e))
    probs = check(Path(a.reports), names, allow)
    if probs:
        print("\n".join(probs))
        return 1
    print(f"all {len(names)} named classes executed with no unexplained skips")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
