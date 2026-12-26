"""tools/check_migration_order.py: a low number passes only for a file named with its reason in registers/migration-edit-allowlist.json.

Runs the real checker on a small made-up tree; git is answered from a table, so no repository or origin/main is needed.
"""
import contextlib
import importlib.util
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("check_migration_order", ROOT / "tools/check_migration_order.py")
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)

V = "services/clinical-core/db/migration/"
R = "services/clinical-core/db/runtime-authority/"
TOP, LATE, OTHER = V + "V1450__top.sql", V + "V1402__late.sql", V + "V1403__other.sql"


class MigrationOrderExceptions(unittest.TestCase):
    def run_checker(self, added=(), modified=(), register=None):
        """Exit code and output of the checker, with TOP on main and the given files added or edited on the branch."""
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for rel in {TOP, *added}:
                (root / rel).parent.mkdir(parents=True, exist_ok=True)
                (root / rel).write_text("SELECT 1;\n", encoding="utf-8")
            allowlist = root / "migration-edit-allowlist.json"
            allowlist.write_text(json.dumps(register or {}), encoding="utf-8")

            def git(*args):
                if args[0] == "ls-tree":
                    return TOP
                return "\n".join(added if "--diff-filter=A" in args else modified)

            out = io.StringIO()
            with mock.patch.multiple(checker, ROOT=root, ALLOWLIST=allowlist, git=git), \
                    mock.patch.object(sys, "argv", ["check_migration_order.py"]), contextlib.redirect_stdout(out):
                return checker.main(), out.getvalue()

    def test_low_number_is_refused_without_an_exception(self):
        code, out = self.run_checker([LATE])
        self.assertEqual(code, 1)
        self.assertIn("is not above V1450", out)

    def test_named_file_passes_and_is_said(self):
        code, out = self.run_checker([LATE], register={"allowedOutOfOrder": [{"path": LATE, "reason": "already applied"}]})
        self.assertEqual(code, 0, out)
        self.assertIn(f"NOTE {LATE}: below V1450", out)

    def test_exception_does_not_cover_another_file(self):
        code, out = self.run_checker([LATE, OTHER], register={"allowedOutOfOrder": [{"path": LATE, "reason": "already applied"}]})
        self.assertEqual(code, 1)
        self.assertIn(f"FAIL {OTHER}", out)
        self.assertNotIn(f"FAIL {LATE}", out)

    def test_exception_needs_a_reason_and_one_whole_path(self):
        for entry in ({"path": LATE, "reason": " "}, {"path": V + "*", "reason": "x"}, {"path": "V1402__late.sql", "reason": "x"}):
            with self.subTest(entry=entry):
                code, out = self.run_checker([LATE], register={"allowedOutOfOrder": [entry]})
                self.assertEqual(code, 1)
                self.assertIn(f"FAIL {LATE}", out)

    def test_the_two_exceptions_do_not_stand_in_for_each_other(self):
        code, out = self.run_checker([LATE], register={"allowed": [{"path": LATE, "reason": "x"}]})
        self.assertEqual(code, 1, out)
        code, out = self.run_checker(modified=[TOP], register={"allowedOutOfOrder": [{"path": TOP, "reason": "x"}]})
        self.assertEqual(code, 1, out)
        self.assertIn("merged migration was edited", out)
        self.assertEqual(self.run_checker(modified=[TOP], register={"allowed": [{"path": TOP, "reason": "x"}]})[0], 0)

    def test_a_number_used_twice_is_never_excused(self):
        twin = V + "V1402__twin.sql"
        code, out = self.run_checker([LATE, twin], register={"allowedOutOfOrder": [{"path": p, "reason": "x"} for p in (LATE, twin)]})
        self.assertEqual(code, 1)
        self.assertIn("duplicate V version", out)

    def test_the_register_names_only_the_shipped_safety_lists(self):
        named = json.loads((ROOT / "registers/migration-edit-allowlist.json").read_text(encoding="utf-8"))["allowedOutOfOrder"]
        self.assertEqual([e["path"] for e in named],
                         [V + "V1402__m07_shipped_safety_lists.sql", R + "R1402__m07_shipped_safety_lists_runtime_scope.sql"])
        for entry in named:
            self.assertTrue((ROOT / entry["path"]).is_file(), entry["path"])


if __name__ == "__main__":
    unittest.main()
