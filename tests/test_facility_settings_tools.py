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

    def test_generated_file_is_current(self):
        errors, text = register.build(ROOT)
        self.assertEqual([], errors)
        self.assertEqual(text, (ROOT / register.OUT).read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
