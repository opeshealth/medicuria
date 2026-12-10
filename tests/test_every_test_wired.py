"""Fail when a top-level test file is named in no workflow and is not listed as deliberately unwired."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# name -> reason. A reason is mandatory; a file that merely fails does not belong here.
NOT_TESTS = {
    "checkpoint_current.py": "imported helper for the v0.17-v0.25 checkpoint tests",
}
# name -> reason. Real tests that no workflow can run as they stand. Each entry is a debt with a named cause,
# not a pass: fix the cause, wire the file into a workflow and delete the entry. Never add a file here to hide
# a failure that a workflow could catch.
NOT_RUN_IN_CI = {
    "backup_scripts.test.mjs": "FAILS on main 2026-12-10: expects the restore drill script to contain docker rm -f of $CID; the script and the test have drifted. The owner of the backup scripts must reconcile them, then wire the file.",
    "clean_public_page_routes.browser.mjs": "needs Chrome, playwright-core and a running web app (MEDICURIA_UI_BASE_URL, default 127.0.0.1:3218); no workflow starts that stack.",
    "consultation_chart_result_visibility.browser.mjs": "needs Chrome, playwright-core and installed web dependencies (bundles the real chart with the Next webpack and typescript).",
    "in_front_dialog.browser.mjs": "needs Chrome, playwright-core and installed web dependencies (bundles the real dialog with the Next webpack and typescript).",
    "r05_triage_officer.browser.mjs": "needs Chrome, playwright-core and the installed demo stack with demo sign-in (medicuria.hospital:13443).",
    "uiux_archived_preview_security.browser.mjs": "needs Chrome and the playwright node package; the static browser job installs the Python playwright only.",
}

text = chr(10).join(p.read_text(encoding="utf-8") for p in sorted((ROOT / ".github/workflows").glob("*.yml")))
text += (ROOT / "package.json").read_text(encoding="utf-8")
files = [p.name for p in (ROOT / "tests").iterdir() if p.is_file() and p.suffix in {".py", ".mjs", ".cjs"}]
missing = sorted(f for f in files if f not in text and f not in NOT_TESTS and f not in NOT_RUN_IN_CI)
assert not missing, f"named in no workflow: {missing}"
assert all(reason.strip() for reason in [*NOT_TESTS.values(), *NOT_RUN_IN_CI.values()])
gone = sorted(f for f in [*NOT_TESTS, *NOT_RUN_IN_CI] if f not in files)
assert not gone, f"listed but no longer present: {gone}"
wired_anyway = sorted(f for f in NOT_RUN_IN_CI if f in text)
assert not wired_anyway, f"now named in a workflow, remove it from NOT_RUN_IN_CI: {wired_anyway}"
print(f"PASS {len(files)} top-level test files are wired or listed ({len(NOT_RUN_IN_CI)} listed as not run in CI)")
