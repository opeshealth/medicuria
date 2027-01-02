"""Every self-skipping PostgreSQL JUnit class must be guarded so that skip == FAIL in the CI lane that runs it.

* tools/pg_required/<service>.txt is the full inventory of self-skipping classes of services/<service>;
  it must equal what a source scan finds (minus the documented allow-list tools/pg_skip_allowlist.txt).
* tools/pg_known_failing_on_main.txt parks classes that already fail on main (reason mandatory); a parked class is
  not listed in its service inventory and still runs (and fails) in the lanes that run the service's tests.
* lane files (m03-triage.txt, ops-*.txt) may only name classes that exist.
* the service list and the inventories are derived by tools/generate_pg_required.py (--check / --write).
* every workflow that sets any *_PG_TEST switch must call tools/assert_surefire_ran.py, every self-skipping class
  must be named by a tools/pg_required/ file that a workflow passes to that guard, and every switch the test
  sources read must be set by a workflow. The switches, classes and lanes are all found by scanning
  services/*/src and .github/workflows; nothing is listed by hand. What does not yet meet this is recorded,
  entry by entry, in tools/pg_lane_known_debt.txt, which may only shrink (LANE_DEBT_CEILING).
* every tools/pg_required/ file a workflow names must exist.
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
KNOWN_FAILING = gen.read_known_failing()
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
        unguarded = found - listed - set(ALLOW) - set(KNOWN_FAILING)
        assert unguarded == set(), f"{s}: self-skipping PG classes not guarded: {sorted(unguarded)}"
        assert listed - found == set(), f"{s}: guarded classes that do not exist/skip: {sorted(listed - found)}"


def test_lane_files_name_existing_classes_only():
    every = set().union(*(scan(s) for s in SERVICES))
    for f in REQ.glob("*.txt"):
        assert set(asr.read_names(f)) <= every, f.name


def test_allow_list_entries_have_reasons_and_exist():
    every = set().union(*(scan(s) for s in SERVICES))
    for name, reason in ALLOW.items():
        assert reason.strip() and name in every


def test_known_failing_entries_have_reasons_exist_and_are_not_also_required():
    every = set().union(*(scan(s) for s in SERVICES))
    for name, reason in KNOWN_FAILING.items():
        assert "known failing on main" in reason, f"{name}: the reason must say 'known failing on main' and what fails"
        assert name in every, f"{name} is parked but is not a self-skipping class any more"
        assert name not in ALLOW, f"{name} is both allow-listed and parked"
    for s in SERVICES:
        both = set(asr.read_names(REQ / f"{s}.txt")) & set(KNOWN_FAILING)
        assert both == set(), f"{s}: required and parked as known failing: {sorted(both)}"


def test_generator_parks_and_restores_a_known_failing_class():
    import tempfile
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        src = tmp / "services/x/src/test/java"
        src.mkdir(parents=True)
        for name in ("APgTest", "BPgTest"):
            (src / f"{name}.java").write_text('class %s{void s(){assumeTrue("1".equals(System.getenv("MEDICURIA_X_PG_TEST")));}}' % name, encoding="utf-8")
        req = tmp / "req"
        req.mkdir()
        (req / "x.txt").write_text("# head\nAPgTest\nBPgTest\n", encoding="utf-8")
        allow = tmp / "allow.txt"
        allow.write_text("", encoding="utf-8")
        known = tmp / "known.txt"
        known.write_text("BPgTest | known failing on main, not yet fixed: example\n", encoding="utf-8")
        text, reasons = gen.plan(tmp, req, allow, known)[req / "x.txt"]
        assert text == "# head\nAPgTest\n" and reasons == ["listed but parked in known.txt: BPgTest"]
        (req / "x.txt").write_text(text, encoding="utf-8")
        assert gen.plan(tmp, req, allow, known) == {}
        known.write_text("", encoding="utf-8")
        text, reasons = gen.plan(tmp, req, allow, known)[req / "x.txt"]
        assert text == "# head\nAPgTest\nBPgTest\n" and reasons == ["not guarded: BPgTest"]


# ---- lanes: derived from the workflows and the sources, never from a hand-written list of switches -------------
SWITCH = re.compile(r"\b[A-Z][A-Z0-9_]*PG_TEST\b")
GUARD = "tools/assert_surefire_ran.py"
LANE_DEBT_FILE = ROOT / "tools/pg_lane_known_debt.txt"
# The debt list may only shrink. Lower this number whenever entries are removed; never raise it.
LANE_DEBT_CEILING = 0


def read_workflows(root=ROOT):
    folder = root / ".github/workflows"
    return {f.name: f.read_text(encoding="utf-8") for f in sorted(folder.iterdir()) if f.suffix in (".yml", ".yaml")}


def lane_debt(root=ROOT, req=REQ, parked=None, workflows=None):
    """Everything that lets a PostgreSQL class skip without a CI lane failing, as `kind:name` strings.

    workflow:<file>  sets a *_PG_TEST switch but never calls the skip guard
    class:<Name>     self-skipping class (source scan) that no workflow gives to the guard: in a tools/pg_required file, by its name on
                     the guard's line, or as a `class:` of the matrix whose name the guard's line takes from "$..._TEST_CLASS"
    switch:<NAME>    switch read by a service's test sources but set by no workflow, so its classes skip in every lane
    """
    workflows = read_workflows(root) if workflows is None else workflows
    parked = set(KNOWN_FAILING if parked is None else parked)
    debt = set()
    set_switches, referenced, in_a_lane = set(), set(), set()
    for name, text in workflows.items():
        here = {m.group(1) for m in re.finditer(r"\b([A-Z][A-Z0-9_]*PG_TEST)\s*[:=]", text)}
        set_switches |= here
        if here and GUARD not in text:
            debt.add(f"workflow:{name}")
        if GUARD in text:
            referenced |= set(re.findall(r"tools/pg_required/([A-Za-z0-9_.-]+\.txt)", text))
            for line in re.findall(re.escape(GUARD) + r"([^\n]*)", text):
                in_a_lane |= set(re.findall(r"(?<![\w./$])[A-Z]\w*Test\b", line))
                if re.search(r'"\$\w*_TEST_CLASS"', line):
                    in_a_lane |= set(re.findall(r"^\s+class: (\w+)\s*$", text, re.M))
    for ref in referenced:
        if (req / ref).is_file():
            in_a_lane |= set(asr.read_names(req / ref))
    for service in gen.services(root, req):
        for cls in scan(service, root) - parked - in_a_lane:
            debt.add(f"class:{cls}")
        src = root / "services" / service / "src"
        for f in src.rglob("*.java") if src.is_dir() else ():
            for switch in set(SWITCH.findall(f.read_text(encoding="utf-8", errors="ignore"))) - set_switches:
                debt.add(f"switch:{switch}")
    return debt


def test_every_pg_lane_calls_the_guard():
    """No new unguarded lane, unlisted class or unset switch; the recorded debt is exact and may only shrink."""
    recorded = asr.read_allow(LANE_DEBT_FILE)
    actual = lane_debt()
    new = sorted(actual - set(recorded))
    assert new == [], f"PostgreSQL classes that can skip silently (fix the lane; do not add to {LANE_DEBT_FILE.name}): {new}"
    stale = sorted(set(recorded) - actual)
    assert stale == [], f"fixed, so delete from {LANE_DEBT_FILE.name} and lower LANE_DEBT_CEILING: {stale}"
    assert len(recorded) <= LANE_DEBT_CEILING, f"{LANE_DEBT_FILE.name} grew to {len(recorded)} entries (ceiling {LANE_DEBT_CEILING})"
    for wf, t in read_workflows().items():
        for ref in re.findall(r"tools/pg_required/([A-Za-z0-9_.-]+\.txt)", t):
            assert (REQ / ref).is_file(), f"{wf} references missing {ref}"


def test_lane_debt_finder_sees_each_kind_of_hole():
    import tempfile
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        src = tmp / "services/x/src/it/java"
        src.mkdir(parents=True)
        for name, switch in (("APgIT", "MEDICURIA_X_PG_TEST"), ("BPgIT", "MEDICURIA_X_PG_TEST"), ("CPgIT", "MEDICURIA_NEW_PG_TEST")):
            (src / f"{name}.java").write_text('class %s{void s(){assumeTrue("1".equals(System.getenv("%s")));}}' % (name, switch), encoding="utf-8")
        req = tmp / "tools/pg_required"
        req.mkdir(parents=True)
        (req / "x.txt").write_text("APgIT\nBPgIT\nCPgIT\n", encoding="utf-8")
        (req / "lane.txt").write_text("APgIT\n", encoding="utf-8")
        guarded = "env:\n  MEDICURIA_X_PG_TEST: '1'\nrun: python3 tools/assert_surefire_ran.py r --required tools/pg_required/lane.txt\n"
        unguarded = "env:\n  MEDICURIA_X_PG_TEST: ${{ matrix.pg }}\nrun: mvn verify\n"
        assert lane_debt(tmp, req, parked=(), workflows={"a.yml": guarded, "b.yml": unguarded}) == {
            "workflow:b.yml", "class:BPgIT", "class:CPgIT", "switch:MEDICURIA_NEW_PG_TEST"}
        full = guarded.replace("lane.txt", "x.txt") + "  MEDICURIA_NEW_PG_TEST: '1'\n"
        assert lane_debt(tmp, req, parked=(), workflows={"a.yml": full}) == set()
        # naming the inventory without calling the guard does not count as a lane
        assert "class:APgIT" in lane_debt(tmp, req, parked=(), workflows={"a.yml": "# see tools/pg_required/x.txt\n"})
        # a class by its name, and the classes of a matrix, count only where the guard is called with them
        (src / "DPgTest.java").write_text('class DPgTest{void s(){assumeTrue("1".equals(System.getenv("MEDICURIA_X_PG_TEST")));}}', encoding="utf-8")
        named = "  MEDICURIA_X_PG_TEST: '1'\nrun: python3 tools/assert_surefire_ran.py r DPgTest\n"
        matrix = "  MEDICURIA_X_PG_TEST: '1'\n          - lane: a\n            class: DPgTest\nrun: python3 tools/assert_surefire_ran.py r %s\n"
        found = lambda text: "class:DPgTest" not in lane_debt(tmp, req, parked=(), workflows={"a.yml": text})
        assert found(named) and found(matrix % '"$M_TEST_CLASS"') and not found(matrix % "OtherTest")
        (src / "DPgTest.java").unlink()
        # a parked class still runs and fails its lane; it is not a silent skip
        assert "class:BPgIT" not in lane_debt(tmp, req, parked={"BPgIT"}, workflows={"a.yml": guarded})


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
