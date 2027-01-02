"""The tracker never believes a level: it is worked out from files, pages, tests and evidence that is still fresh."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import tracker  # noqa: E402


class TrackerTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.put("docs/spec/05-modules/laboratory.md", "# Laboratory")
        self.put("apps/web/app/workforce/(desk)/laboratory/result-entry/page.tsx", "x")
        self.put("services/lab.java", "one")
        self.put("tests/lab.test.mjs", "t")
        self.git("init", "-q")
        self.git("config", "user.email", "t@example.invalid")
        self.git("config", "user.name", "t")
        self.first = self.commit("first")

    def tearDown(self):
        self.tmp.cleanup()

    def put(self, name, text):
        p = self.root / name
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")

    def git(self, *a):
        return subprocess.run(["git", "-c", "commit.gpgsign=false", *a], cwd=self.root, check=True, capture_output=True, text=True).stdout.strip()

    def commit(self, text):
        self.git("add", "-A")
        self.git("commit", "-q", "--no-verify", "-m", text)
        return self.git("rev-parse", "HEAD")

    def feature(self, **more):
        return {"id": "lab-enter", "name": "Enter a result", "who": "Laboratory", "accept": "A scientist enters one alone",
                "pages": ["/workforce/laboratory/result-entry"], "files": ["services/lab.java"], "tests": ["tests/lab.test.mjs"], "left": [], **more}

    def judge(self, *features, base=None):
        self.put("registers/tracker.d/laboratory.json", json.dumps({"title": "Laboratory", "needed": "second", "features": list(features)}))
        _, rows, errors, orphans = tracker.judge(self.root, base)
        return rows[0]["level"] if rows else None, errors, orphans, rows

    def full(self, commit):
        return {"tested": {"commit": commit, "day": "2027-01-02"}, "seen": {"commit": commit, "day": "2027-01-02", "by": "developer", "languages": ["en", "fr"]},
                "accepted": {"commit": commit, "day": "2027-01-02", "job": "Laboratory scientist"}}

    def test_a_level_rises_only_with_evidence(self):
        proof = self.full(self.first)
        self.assertEqual(self.judge(self.feature())[0], "BUILT")
        self.assertEqual(self.judge(self.feature(tested=proof["tested"]))[0], "TESTED")
        self.assertEqual(self.judge(self.feature(**proof))[0], "ACCEPTED")
        self.assertEqual(self.judge(self.feature(accepted=proof["accepted"]))[0], "BUILT", "accepted without a test and a look is not accepted")
        self.assertEqual(self.judge(self.feature(**proof, left=["print"]))[0], "PARTIAL")

    def test_a_change_after_the_proof_takes_the_level_back(self):
        proof = self.full(self.first)
        self.put("services/lab.java", "two")
        level, errors, _, rows = self.judge(self.feature(**proof))
        self.assertEqual((level, errors), ("BUILT", []))
        self.assertIn("out of date", rows[0]["remarks"][0])

    def test_what_is_gone_or_invented_fails(self):
        level, errors, *_ = self.judge(self.feature(files=["services/gone.java"]))
        self.assertEqual(level, "MISSING")
        self.assertIn("services/gone.java is gone", errors[0])
        self.assertIn("is gone", self.judge(self.feature(pages=["/workforce/laboratory/none"]))[1][0])
        self.assertIn("not in the history", self.judge(self.feature(tested={"commit": "a" * 40, "day": "2027-01-02"}))[1][0])
        self.assertIn("no test is named", self.judge(self.feature(tests=[], tested={"commit": self.first, "day": "2027-01-02"}))[1][0])

    def test_a_feature_cannot_disappear_in_silence(self):
        self.judge(self.feature())
        base = self.commit("tracked")
        self.assertTrue(any("disappeared" in e for e in self.judge(self.feature(id="other"), base=base)[1]))
        gone = self.feature(removed={"day": "2027-01-02", "decision": "Owner: not needed"})
        self.assertEqual(self.judge(gone, base=base)[1], [])
        self.assertTrue(self.judge(self.feature(removed={"day": "2027-01-02"}), base=base)[1])

    def test_a_page_without_a_feature_is_named(self):
        self.assertEqual(self.judge(self.feature(pages=[]))[2], ["/workforce/laboratory/result-entry"])
        self.assertEqual(self.judge(self.feature())[2], [])

    def test_an_address_of_the_page_catalogue_is_a_page(self):
        self.put("apps/web/lib/app-shell/catalog.json", json.dumps({"shared": {"screens": []}, "extraHomes": {},
                 "groups": [{"modules": [{"home": "/workforce/surgery", "screens": [{"id": "x", "route": "/workforce/surgery/theatre-schedule"}]}]}]}))
        level, errors, orphans, _ = self.judge(self.feature(pages=["/workforce/surgery/theatre-schedule", "/workforce/laboratory/result-entry"]))
        self.assertEqual((level, errors, orphans), ("BUILT", [], ["/workforce/surgery"]))


if __name__ == "__main__":
    unittest.main()
