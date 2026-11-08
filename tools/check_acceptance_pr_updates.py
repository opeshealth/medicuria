#!/usr/bin/env python3
"""Reject implementation PRs that omit acceptance-register updates."""
import subprocess
import sys

SOURCE_PREFIXES = ("services/", "apps/", "packages/", "contracts/openapi/")
SOURCE_EXTS = (".java", ".go", ".py", ".ts", ".tsx", ".sql", ".yaml", ".yml", ".json", ".mjs", ".cjs")
MATRIX_PREFIX = "registers/acceptance/modules/"

def check(paths):
    code = [p for p in paths if p.startswith(SOURCE_PREFIXES) and p.endswith(SOURCE_EXTS)]
    if code and not any(p.startswith(MATRIX_PREFIX) and p.endswith(".json") for p in paths):
        return ["Source changes require the relevant module acceptance JSON to be updated in the same PR."]
    return []

if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: check_acceptance_pr_updates.py BASE_SHA")
    result = subprocess.run(["git", "diff", "--name-only", sys.argv[1] + "...HEAD"], capture_output=True, text=True, check=True)
    errors = check(result.stdout.splitlines())
    for error in errors:
        print("ACCEPTANCE ERROR:", error, file=sys.stderr)
    if errors:
        sys.exit(1)
    print("Acceptance-source accounting passed")
