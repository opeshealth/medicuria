"""Every self-skipping PostgreSQL JUnit class must be guarded so that skip == FAIL in the CI lane that runs it.

* tools/pg_required/<service>.txt is the full inventory of self-skipping classes of services/<service>;
  it must equal what a source scan finds (minus the documented allow-list tools/pg_skip_allowlist.txt).
* lane files (m03-triage.txt, ops-*.txt) may only name classes that exist.
* every workflow that switches on the PG flag of one of the six services above must call tools/assert_surefire_ran.py, and every
  tools/pg_required/ file it names must exist.
"""
import importlib.util
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SERVICES = ["clinical-core", "operations-core", "scheduling-core", "nutrition-core", "pharmacy-core", "referrals-core", "hr-payroll-core", "audit-relay"]
spec = importlib.util.spec_from_file_location("asr", ROOT / "tools/assert_surefire_ran.py")
asr = importlib.util.module_from_spec(spec)
spec.loader.exec_module(asr)
SERVICES = SERVICES + ["content-client"]
REQ = ROOT / "tools/pg_required"
SERVICES = SERVICES + ["analytics-feed"]
SERVICES = SERVICES + ["specialty-core", "portal-core", "insurance-core"]
ALLOW = asr.read_allow(ROOT / "tools/pg_skip_allowlist.txt")
SERVICES = SERVICES + ["privacy-client"]
SERVICES = SERVICES + ["privacy-core"]
SERVICES = SERVICES + ["reliability-core"]
SERVICES = SERVICES + ["programmes-core", "analytics-core"]


def scan(service):
    found = set()
    for f in (ROOT / "services" / service / "src").rglob("*.java"):
        t = f.read_text(encoding="utf-8", errors="ignore")
        if re.search(r"assume(True|False)", t) and "PG_TEST" in t:
            found.add(f.stem)
    return found


def test_full_inventory_matches_source_scan():
    for s in SERVICES:
        listed = set(asr.read_names(REQ / f"{s}.txt"))
        found = scan(s)
        assert found - listed - set(ALLOW) == set(), f"{s}: self-skipping PG classes not guarded: {sorted(found - listed - set(ALLOW))}"
        assert listed - found == set(), f"{s}: guarded classes that do not exist/skip: {sorted(listed - found)}"


def test_lane_files_name_existing_classes_only():
    every = set().union(*(scan(s) for s in SERVICES))
    for f in REQ.glob("*.txt"):
        assert set(asr.read_names(f)) <= every, f.name


def test_allow_list_entries_have_reasons_and_exist():
    every = set().union(*(scan(s) for s in SERVICES))
    for name, reason in ALLOW.items():
        assert reason.strip() and name in every


def test_every_pg_lane_calls_the_guard():
    for wf in (ROOT / ".github/workflows").glob("*.yml"):
        t = wf.read_text(encoding="utf-8")
        if re.search(r"MEDICURIA_(CC|OPS|M02|M16|NUTRITION|HR|PHARMACY|PRIVACY)_PG_TEST:\s*'1'", t):
            assert "tools/assert_surefire_ran.py" in t, f"{wf.name} enables PG tests without the skip guard"
        for ref in re.findall(r"tools/pg_required/([A-Za-z0-9_.-]+\.txt)", t):
            assert (REQ / ref).is_file(), f"{wf.name} references missing {ref}"
