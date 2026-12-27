"""Guard for hardcoded hospital choices and the facility settings register."""
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import build_facility_settings as register  # noqa: E402
import check_hardcoded_settings as guard  # noqa: E402

SAMPLES = {
    "currency": 'String c="XAF";',
    "time_zone": 'String z="Africa/Douala";',
    "phone": 'String p="+237 699 00 11 22";',
    "hospital_name": 'String n="Laquintinie Hospital";',
    "price": "int unitPrice = 2500;",
    "duration": "Duration d=Duration.ofMinutes(45);",
}


class GuardTest(unittest.TestCase):
    def run_guard(self, source, entries):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            java = root / "services/x/src/main/java/A.java"
            java.parent.mkdir(parents=True)
            java.write_text(source, encoding="utf-8")
            (root / "apps/web").mkdir(parents=True)
            (root / "registers").mkdir()
            (root / guard.ALLOWLIST).write_text(json.dumps({"entries": entries}), encoding="utf-8")
            return guard.check(root)[0]

    def entry(self, **change):
        return {"file": "services/x/src/main/java/A.java", "kind": "currency", "text": "XAF", "count": 1,
                "category": "to_fix", "reason": "moves to the facility profile", **change}

    def test_each_kind_is_found(self):
        for kind, source in SAMPLES.items():
            self.assertTrue(any(f" {kind} " in e for e in self.run_guard(source, [])), kind)

    def test_comment_is_ignored(self):
        self.assertEqual([], self.run_guard("// XAF\n/* Africa/Douala */", []))

    def test_allow_list_rules(self):
        self.assertEqual([], self.run_guard(SAMPLES["currency"], [self.entry()]))
        self.assertTrue(self.run_guard(SAMPLES["currency"], [self.entry(reason="")]))
        self.assertTrue(self.run_guard(SAMPLES["currency"], [self.entry(category="other")]))
        self.assertTrue(self.run_guard(SAMPLES["currency"] * 2, [self.entry()]))
        self.assertTrue(self.run_guard("", [self.entry()]))

    def run_two_people(self, java="", sql="", entries=(), baseline=None):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name, text in (("src/main/java/A.java", java), ("db/migration/V1__a.sql", sql)):
                path = root / "services/x" / name
                path.parent.mkdir(parents=True)
                path.write_text(text, encoding="utf-8")
            (root / "apps/web").mkdir(parents=True)
            (root / "registers").mkdir()
            (root / guard.ALLOWLIST).write_text(json.dumps({"entries": list(entries)}), encoding="utf-8")
            if baseline is not None:
                (root / guard.BASELINE).write_text(json.dumps(baseline), encoding="utf-8")
            errors = guard.check(root)[0]
            guard.shrink(root)
            return errors, guard.check(root)[0]

    REFUSAL = 'if(a.actor().equals(row.get("created_by")))throw new WorkflowViolation("maker_checker_denied");'

    def test_a_second_person_without_a_setting_is_refused(self):
        self.assertIn("Read a setting", self.run_two_people(java=self.REFUSAL)[0][0])
        self.assertEqual(1, len(self.run_two_people(java='if(a.actor().equals(author))throw new Violation("no");')[0]))
        for sql in ("CREATE TABLE t(CHECK(approved_by IS NULL OR approved_by<>created_by));", "BEGIN\n IF NEW.decided_by=OLD.asked_by THEN RAISE EXCEPTION 'x'; END IF;"):
            self.assertEqual(1, len(self.run_two_people(sql=sql)[0]), sql)

    def test_a_second_person_that_reads_a_setting_passes(self):
        for java in ('if(alone&&!SecondPerson.oneMay(jdbc,a,"M22",COUNT))throw new WorkflowViolation("maker_checker_denied");',
                     'if(!a.actor().equals(row.get("created_by")))throw new WorkflowViolation("only_the_author");', "// " + self.REFUSAL):
            self.assertEqual([], self.run_two_people(java=java)[0], java)
        for sql in ("ALTER TABLE t ADD CHECK(approved_by<>created_by OR single_person_allowed);",
                    "IF NEW.created_by<>OLD.created_by THEN RAISE EXCEPTION 'immutable'; END IF;", "-- approved_by<>created_by"):
            self.assertEqual([], self.run_two_people(sql=sql)[0], sql)

    def test_the_lists_of_two_people_only_shrink(self):
        row = {"file": "services/x/src/main/java/A.java", "text": 'throw new WorkflowViolation("maker_checker_denied"', "count": 1}
        self.assertEqual([], self.run_two_people(java=self.REFUSAL, baseline={"most": 1, "entries": [row]})[0])
        self.assertEqual([], self.run_two_people(java=self.REFUSAL, entries=[{**row, "kind": "second_person", "category": "never_setting", "reason": "own pay is never one's own decision"}])[0])
        grown, _ = self.run_two_people(java=self.REFUSAL * 2, baseline={"most": 1, "entries": [{**row, "count": 2}]})
        self.assertTrue(any("only shrinks" in e for e in grown))
        gone, after = self.run_two_people(baseline={"most": 1, "entries": [row]})
        self.assertTrue(any("--shrink" in e for e in gone))
        self.assertEqual([], after)

    def test_a_pattern_is_tried_only_near_its_words_and_loses_nothing(self):
        text = "\n".join(["int a = 1;"] * 5 + list(SAMPLES.values()) + ["now.plusDays(", "  30)", "x"] + ["int b = 2;"] * 5)
        for kind, pattern in guard.PATTERNS.items():
            self.assertEqual([m.span() for m in pattern.finditer(text)], [m.span() for m in guard.matches(text, kind, text.lower())], kind)

    def test_repository(self):
        self.assertEqual([], guard.check(ROOT)[0])


class RegisterTest(unittest.TestCase):
    def build(self, *extra):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "registers/facility-settings.d").mkdir(parents=True)
            (root / "apps/web/lib/app-shell").mkdir(parents=True)
            (root / "apps/web/lib/app-shell/catalog.json").write_text('{"id":"M29-S01"}', encoding="utf-8")
            (root / "registers/facility-settings.json").write_text('{"settings":[]}', encoding="utf-8")
            (root / "registers/facility-settings.d/x.json").write_text(json.dumps(extra), encoding="utf-8")
            errors, text = register.build(root)
            return errors, json.loads(text)

    def entry(self, **change):
        return {"key": "m27.releaseHours", "module": "M27", "labelEn": "a", "labelFr": "b", "type": "integer", "default": 1, "min": 1, "max": 2,
                "scope": "facility", "ownerService": "operations-core", "readApi": "GET /api/v1/operations/M27/settings",
                "writeApi": "PUT /api/v1/operations/M27/settings", "screenId": "M29-S01", "permission": "p", "effect": "immediate", "basis": "c", **change}

    def test_entry_of_another_branch_is_merged(self):
        errors, rows = self.build(self.entry())
        self.assertEqual([], errors)
        self.assertEqual("/api/operations/proxy/M27/settings", rows[0]["web"]["read"])
        self.assertEqual("working", rows[0]["state"])

    def test_bad_entries_fail(self):
        missing = self.entry()
        del missing["basis"]
        decision = {"path": "/api/x/proxy/y", "idField": "i", "statusField": "s", "statusValue": "D"}
        for bad in ([missing], [self.entry(), self.entry()], [self.entry(screenId="M99-S01")], [self.entry(scope="cell")],
                    [self.entry(clinical=True, web={"decision": decision})], [self.entry(type="secret", default="x")],
                    [self.entry(web={"read": "https://example.org/x"})]):
            self.assertTrue(self.build(*bad)[0], bad)

    def test_a_module_with_topics_leaves_few_settings_without_one(self):
        errors, text = register.build(ROOT)
        self.assertEqual([], errors)
        rows = json.loads(text)
        headed = {row["module"] for row in rows if "topic" in row}
        # A new setting without a topic stands under "Other rules"; many there means that a topic is missing.
        self.assertLess(len([row["key"] for row in rows if row["module"] in headed and "topic" not in row]), 20)
        self.assertIn("M11", headed)

    def test_generated_file_is_current(self):
        errors, text = register.build(ROOT)
        self.assertEqual([], errors)
        self.assertEqual(text, (ROOT / register.OUT).read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
