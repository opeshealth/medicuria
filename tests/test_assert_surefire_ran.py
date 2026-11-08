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
