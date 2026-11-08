#!/usr/bin/env python3
"""Fail when named JUnit classes did not really execute (missing report, zero tests, or any skipped test).

Usage: assert_surefire_ran.py <surefire-reports-dir> <ClassSimpleName> [...]
PostgreSQL integration tests self-skip via Assumptions when an env var is absent; a skipped run reports
green. CI lanes that are supposed to run a class call this after `mvn test` so a silent skip becomes a failure.
"""
import sys
import xml.etree.ElementTree as ET
from pathlib import Path


def check(reports: Path, names):
    problems = []
    for name in names:
        files = sorted(reports.glob(f"TEST-*.{name}.xml"))
        if not files:
            problems.append(f"{name}: no surefire report found in {reports}")
            continue
        for f in files:
            root = ET.parse(f).getroot()
            tests, skipped = int(root.get("tests", 0)), int(root.get("skipped", 0))
            bad = int(root.get("failures", 0)) + int(root.get("errors", 0))
            if tests == 0 or skipped > 0 or bad > 0:
                problems.append(f"{name}: tests={tests} skipped={skipped} failed={bad} ({f.name})")
    return problems


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit("usage: assert_surefire_ran.py <reports-dir> <Class> [...]")
    probs = check(Path(sys.argv[1]), sys.argv[2:])
    if probs:
        print("\n".join(probs))
        sys.exit(1)
    print("all named classes executed with no skips")
