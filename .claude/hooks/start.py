"""Tells every new session where the project stands, from the files themselves and not from memory."""
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def run(*cmd, seconds=25):
    try:
        return subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=seconds).stdout.strip()
    except (OSError, subprocess.TimeoutExpired):
        return "(not read in time)"


sys.stdout.reconfigure(encoding="utf-8")
page = ROOT / "docs" / "spec" / "TRACKER.md"
levels = [x for x in page.read_text(encoding="utf-8").splitlines()[:16] if x.startswith("| ") and " of " in x] if page.exists() else []
loose = run("git", "status", "--porcelain", "--untracked-files=no").splitlines()
print("Medicuria, state of the folder now")
print("Branch:", run("git", "branch", "--show-current"), "| changed files not committed:", len(loose))
print("Last commits:\n" + run("git", "log", "--oneline", "-3"))
if levels:
    print("Tracker (docs/spec/TRACKER.md, may be older than the code; python tools/tracker.py next = what is left):\n" + "\n".join(levels))
print("Goal and order of work: docs/GOAL.md. /plan before building, /verify before saying ready.")
