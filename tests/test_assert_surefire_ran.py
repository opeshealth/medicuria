# The check that required Java tests really ran: a skipped, missing or failed class is reported, and an exception needs a reason.
# Needs no database, browser or running service.
import importlib.util
import tempfile
from pathlib import Path

spec = importlib.util.spec_from_file_location("asr", Path(__file__).resolve().parents[1] / "tools/assert_surefire_ran.py")
asr = importlib.util.module_from_spec(spec)
spec.loader.exec_module(asr)


def report(d, name, tests, skipped=0, failures=0):
    (d / f"TEST-org.x.{name}.xml").write_text(
        f'<testsuite name="org.x.{name}" tests="{tests}" skipped="{skipped}" failures="{failures}" errors="0"/>', encoding="utf-8")


def test_executed_class_passes():
    with tempfile.TemporaryDirectory() as t:
        d = Path(t); report(d, "A", 3)
        assert asr.check(d, ["A"]) == []


def test_skipped_missing_empty_and_failed_are_reported():
    with tempfile.TemporaryDirectory() as t:
        d = Path(t); report(d, "S", 3, skipped=3); report(d, "E", 0); report(d, "F", 2, failures=1)
        out = asr.check(d, ["S", "E", "F", "Absent"])
        assert len(out) == 4 and any("Absent" in o for o in out)


def test_allow_list_prints_skipped_allowed_and_does_not_fail(capsys):
    with tempfile.TemporaryDirectory() as t:
        d = Path(t); report(d, "S", 2, skipped=2)
        assert asr.check(d, ["S", "Absent"], {"S": "needs a real HL7 gateway", "Absent": "needs hardware"}) == []
        out = capsys.readouterr().out
        assert "SKIPPED-ALLOWED: S (needs a real HL7 gateway)" in out and "SKIPPED-ALLOWED: Absent" in out


def test_allow_list_never_hides_a_failure():
    with tempfile.TemporaryDirectory() as t:
        d = Path(t); report(d, "F", 2, failures=1)
        assert len(asr.check(d, ["F"], {"F": "reason"})) == 1


def test_allow_file_requires_a_reason_and_required_file_parses_comments():
    with tempfile.TemporaryDirectory() as t:
        d = Path(t)
        (d / "a.txt").write_text("A | because\n# c\n", encoding="utf-8")
        assert asr.read_allow(d / "a.txt") == {"A": "because"}
        (d / "b.txt").write_text("A |\n", encoding="utf-8")
        try:
            asr.read_allow(d / "b.txt"); raise AssertionError("expected ValueError")
        except ValueError:
            pass
        (d / "r.txt").write_text("# h\nX\n\nY # tail\n", encoding="utf-8")
        assert asr.read_names(d / "r.txt") == ["X", "Y"]


def test_main_with_required_file_exit_codes():
    with tempfile.TemporaryDirectory() as t:
        d = Path(t); report(d, "X", 1); report(d, "Y", 1, skipped=1)
        (d / "r.txt").write_text("X\nY\n", encoding="utf-8")
        assert asr.main([str(d), "--required", str(d / "r.txt")]) == 1
        (d / "al.txt").write_text("Y | external gateway\n", encoding="utf-8")
        assert asr.main([str(d), "--required", str(d / "r.txt"), "--allow", str(d / "al.txt")]) == 0
