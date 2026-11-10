"""Fail when a top-level test file is named in no workflow and is not listed as deliberately unwired."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# name -> reason. A reason is mandatory; a file that merely fails does not belong here.
NOT_TESTS = {
    "checkpoint_current.py": "imported helper for the v0.17-v0.25 checkpoint tests",
}

text = chr(10).join(p.read_text(encoding="utf-8") for p in sorted((ROOT / ".github/workflows").glob("*.yml")))
text += (ROOT / "package.json").read_text(encoding="utf-8")
files = [p.name for p in (ROOT / "tests").iterdir() if p.is_file() and p.suffix in {".py", ".mjs", ".cjs"}]
missing = sorted(f for f in files if f not in text and f not in NOT_TESTS)
assert not missing, f"named in no workflow: {missing}"
assert all(reason.strip() for reason in NOT_TESTS.values())
print(f"PASS {len(files)} top-level test files are wired or listed")
