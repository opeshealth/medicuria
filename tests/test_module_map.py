"""The module map (docs/architecture/MODULE-MAP.md) names only things that exist, and its check really fails when something is gone."""
import contextlib
import io
import re
import sys
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import build_module_map as module_map  # noqa: E402

PLATFORM = ROOT / "docs/architecture/PLATFORM.md"


class ModuleMapTest(unittest.TestCase):
    def problems_with(self, code, **change):
        """The problems found when one hand-written entry is replaced by a wrong one."""
        wrong = {**module_map.MODULES, code: module_map.MODULES[code]._replace(**change)}
        with mock.patch.object(module_map, "MODULES", wrong):
            return module_map.build()[1]

    def test_the_page_is_current_and_everything_exists(self):
        errors = io.StringIO()
        with contextlib.redirect_stderr(errors), contextlib.redirect_stdout(io.StringIO()):
            result = module_map.main(["--check"])
        self.assertEqual(result, 0, errors.getvalue())

    def test_all_modules_have_one_row(self):
        rows = [line for line in module_map.build()[0].splitlines() if line.startswith("| [")]
        self.assertEqual(len([r for r in rows if module_map.SPEC in r.split("|")[1]]), 41)

    def test_a_missing_folder_is_found(self):
        self.assertIn("M11: apps/web/components/gone does not exist", self.problems_with("M11", web=("components/gone",)))

    def test_a_missing_test_is_found(self):
        self.assertIn("M11: test class GoneTest not found in clinical-core", self.problems_with("M11", tests=("GoneTest",)))

    def test_a_missing_table_is_found(self):
        self.assertIn("M22: no table matches gone_*", self.problems_with("M22", tables=("stock_*", "gone_*")))

    def test_a_missing_event_is_found(self):
        self.assertIn("M11: event lab.gone is not in the Java code of clinical-core", self.problems_with("M11", out="`lab.gone` to M37"))

    def test_a_missing_class_is_found(self):
        self.assertIn("M14: no class Gone* in org.medicuria.operations", self.problems_with("M14", java="Gone*"))

    def test_a_module_without_an_entry_is_found(self):
        fewer = {k: v for k, v in module_map.MODULES.items() if k != "M40"}
        with mock.patch.object(module_map, "MODULES", fewer):
            self.assertTrue(any(p.startswith("M40") for p in module_map.build()[1]))

    def test_the_platform_page_links_and_programs_exist(self):
        text = PLATFORM.read_text(encoding="utf-8")
        self.assertEqual(module_map.broken_links(text), [])
        # Every service folder that holds a program is on the page.
        for folder in (ROOT / "services").iterdir():
            if (folder / "Dockerfile").is_file():
                self.assertIn(folder.name, text)

    def test_links_to_headings_exist(self):
        for page in (PLATFORM, ROOT / module_map.PAGE):
            for target, anchor in re.findall(r"\]\(([^)#]+\.md)#([^)]+)\)", page.read_text(encoding="utf-8")):
                headings = re.findall(r"^#+ (.+)$", (page.parent / target).read_text(encoding="utf-8"), re.M)
                slugs = {re.sub(r"[^\w\- ]", "", h.lower()).replace(" ", "-") for h in headings}
                self.assertIn(anchor, slugs, f"{page.name} -> {target}")


if __name__ == "__main__":
    unittest.main()
