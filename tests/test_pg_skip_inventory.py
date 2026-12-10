"""Every self-skipping PostgreSQL JUnit class must be guarded so that skip == FAIL in the CI lane that runs it.

* tools/pg_required/<service>.txt is the full inventory of self-skipping classes of services/<service>;
  it must equal what a source scan finds (minus the documented allow-list tools/pg_skip_allowlist.txt).
* lane files (m03-triage.txt, ops-*.txt) may only name classes that exist.
* the service list and the inventories are derived by tools/generate_pg_required.py (--check / --write).
* every workflow that switches on one of the PG flags named in test_every_pg_lane_calls_the_guard must call tools/assert_surefire_ran.py, and every
  tools/pg_required/ file it names must exist.
"""
import importlib.util
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("generate_pg_required", ROOT / "tools/generate_pg_required.py")
gen = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gen)
asr = gen.asr
REQ = ROOT / "tools/pg_required"
ALLOW = asr.read_allow(ROOT / "tools/pg_skip_allowlist.txt")
# Derived from the source tree: every service that has a self-skipping PostgreSQL class or an inventory file.
SERVICES = gen.services()
scan = gen.scan


def test_services_are_derived_from_the_source_tree():
    on_disk = {d.name for d in (ROOT / "services").iterdir() if d.is_dir() and scan(d.name)}
    assert on_disk <= set(SERVICES), sorted(on_disk - set(SERVICES))
    assert "clinical-core" in SERVICES and "operations-core" in SERVICES


def test_scan_sees_classes_that_skip_through_a_fixture():
    import tempfile
    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / "services/x/src/test/java"
        src.mkdir(parents=True)
        (src / "Fixture.java").write_text('class Fixture{static boolean enabled(){return "1".equals(System.getenv("MEDICURIA_X_PG_TEST"));}}', encoding="utf-8")
        (src / "ViaFixturePgTest.java").write_text("class ViaFixturePgTest{void s(){assumeTrue(Fixture.enabled());}}", encoding="utf-8")
        (src / "DirectPgTest.java").write_text('class DirectPgTest{void s(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_X_PG_TEST")));}}', encoding="utf-8")
        (src / "PlainTest.java").write_text("class PlainTest{void s(){assumeTrue(Other.ready());}}", encoding="utf-8")
        assert scan("x", Path(tmp)) == {"ViaFixturePgTest", "DirectPgTest"}


def test_generator_reports_no_drift():
    changes = gen.plan()
    assert changes == {}, {p.name: reasons for p, (_, reasons) in changes.items()}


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


if __name__ == "__main__":
    failed = 0
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            try:
                fn()
                print("PASS", name)
            except AssertionError as e:
                failed += 1
                print("FAIL", name, str(e)[:2000])
    raise SystemExit(1 if failed else 0)
