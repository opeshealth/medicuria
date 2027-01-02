"""The import of a former system's institutional data: what the program writes for made-up rows. Run: python -m unittest tests.test_legacy_import"""
import hashlib
import json
import pathlib
import sqlite3
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools" / "legacy_import"))
import legacy_import as tool  # noqa: E402

CELL = "00000000-0000-4000-8000-000000000001"


class LegacyImportTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = pathlib.Path(self.tmp.name)
        db = sqlite3.connect(self.dir / "old.sqlite")
        db.executescript("""CREATE TABLE dep(id INTEGER,name TEXT);INSERT INTO dep VALUES(7,'STORE');
        CREATE TABLE person(id INTEGER,g TEXT,f TEXT,s TEXT,b TEXT,c TEXT,password TEXT);INSERT INTO person VALUES(5,'Ana','O''Neil','F','1990-04-30 23:00:00','2024-01-02 08:00:00','hunter2');
        CREATE TABLE rng(id INTEGER,form TEXT,lo REAL,hi REAL);INSERT INTO rng VALUES(9,'x-test',0.0,20.0);""")
        db.commit()
        db.close()
        self.plan = {"cell": CELL, "facility": CELL, "tenant": CELL, "actor": CELL, "time_zone": "Africa/Douala", "import_ref": "IMPORT:example", "source_label": "Old ID", "range_label": "Old range",
                     "columns": {"department": {"table": "dep"}, "staff": {"table": "person", "given": "g", "family": "f", "sex": "s", "born": "b", "created": "c"}, "range": {"table": "rng", "form": "form", "low": "lo", "high": "hi"}},
                     "departments": [{"source_id": 7, "code": "STORE", "name": "Store"}],
                     "staff": [{"source_id": 5, "department_code": "STORE", "position_code": "CLERK", "letters": "STO"}],
                     "ranges": [{"source_id": 9, "test": "X", "analyte": "X", "unit": "mm/hr", "sex": "FEMALE"}],
                     "birth_dates": {"5": "00000000-0000-4000-8000-000000000005"}}

    def tearDown(self):
        self.tmp.cleanup()

    def run_tool(self):
        (self.dir / "plan.json").write_text(json.dumps(self.plan), "utf-8")
        subprocess.run([sys.executable, str(ROOT / "tools/legacy_import/legacy_import.py"), str(self.dir / "old.sqlite"), str(self.dir / "plan.json"), str(self.dir)], check=True, capture_output=True)
        return {n: (self.dir / n).read_text("utf-8") for n in ("hr.sql", "clinical.sql", "hr-birth-dates.sql")}

    def test_same_files_each_time_and_no_secret(self):
        first = self.run_tool()
        self.assertEqual(first, self.run_tool())
        for text in first.values():
            self.assertNotIn("hunter2", text)
            self.assertNotRegex(text, r"(?i)disable trigger|session_replication_role|drop constraint")
            self.assertEqual((text.count("\nBEGIN;"), text.count("\nCOMMIT;")), (1, 1))

    def test_a_person_joins_without_a_sign_in_and_born_on_the_hospitals_day(self):
        text = self.run_tool()["hr.sql"]
        self.assertIn("'O''Neil'", text)
        self.assertIn("'ONBOARDING'", text)
        self.assertNotIn("user_ref", text)
        self.assertIn("'1990-05-01'", text)

    def test_birth_date_is_corrected_only_from_the_day_loaded_before(self):
        text = self.run_tool()["hr-birth-dates.sql"]
        self.assertIn("'1990-04-30'::date,'1990-05-01'::date", text)
        self.assertIn("birth_date=r.was", text)

    def test_a_range_is_a_proposal_with_the_digest_of_the_service(self):
        text = self.run_tool()["clinical.sql"]
        self.assertIn("'PROPOSED'", text)
        self.assertNotIn("reviewed_by", text)
        payload = ("Proposal[testCode=X, analyteCode=X, unit=mm/hr, reasonCode=null, display=null, terminologySystem=null, terminologyCode=null, specimenTypeCode=null, lowerBound=0, upperBound=20, "
                   "timerSeconds=null, escalateToRoleCode=null, sourceRef=Old range 9, x-test, appliesToSex=FEMALE, ageFromDays=null, ageToDays=null]")
        self.assertIn(hashlib.sha256("\x1f".join(("lab.config.propose", "REFERENCE_INTERVAL", payload)).encode()).hexdigest(), text)

    def test_filler_is_no_value(self):
        self.assertEqual([tool.written(x) for x in (None, " ", "......", "--", " B 2 ")], [None, None, None, None, "B 2"])

    def test_literals(self):
        self.assertEqual([tool.lit(x) for x in (None, " ", "a'b", "a\\b", 3, True)], ["NULL", "NULL", "'a''b'", "E'a\\\\b'", "3", "true"])


if __name__ == "__main__":
    unittest.main()
