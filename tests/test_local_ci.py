"""The local runner must select like GitHub does and must refuse, not pass, what it cannot reproduce."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import local_ci as ci  # noqa: E402


class Selection(unittest.TestCase):
    def test_path_patterns(self):
        self.assertTrue(ci.path_matches("services/operations-core/**", "services/operations-core/db/migration/V1.sql"))
        self.assertTrue(ci.path_matches("**/db/migration/**", "services/x/db/migration/V1.sql"))
        self.assertTrue(ci.path_matches("tests/m11_*.mjs", "tests/m11_lab.mjs"))
        self.assertFalse(ci.path_matches("tests/*.mjs", "tests/deep/m11.mjs"))
        self.assertFalse(ci.path_matches("apps/web/**", "apps/webother/x"))
        self.assertFalse(ci.any_path(["docs/**", "!docs/private/**"], ["docs/private/a.md"]))

    def test_pull_request_selection(self):
        self.assertTrue(ci.selected_for_pr({True: {"pull_request": None, "push": None}}, ["a"]))
        self.assertTrue(ci.selected_for_pr({"on": {"pull_request": {"paths": ["a/**"]}}}, ["a/b"]))
        self.assertFalse(ci.selected_for_pr({"on": {"pull_request": {"paths": ["a/**"]}}}, ["b/b"]))
        self.assertFalse(ci.selected_for_pr({"on": {"push": None}}, ["a"]))
        self.assertFalse(ci.selected_for_pr({"on": {"pull_request": {"branches": ["release"]}}}, ["a"]))


class Refusal(unittest.TestCase):
    def test_conditions(self):
        ctx = {"github.event_name": "pull_request"}
        self.assertTrue(ci.condition(None, False, ctx))
        self.assertFalse(ci.condition(None, True, ctx))
        self.assertTrue(ci.condition("always()", True, ctx))
        self.assertFalse(ci.condition("failure()", False, ctx))
        self.assertTrue(ci.condition("github.event_name == 'pull_request'", False, ctx))
        self.assertFalse(ci.condition("github.event_name != 'pull_request'", False, ctx))

    def test_a_step_that_follows_another_step(self):
        follows = "${{ !cancelled() && steps.boot.outcome == 'success' }}"
        self.assertTrue(ci.condition(follows, True, {"steps.boot.outcome": "success"}))  # an earlier failure does not skip it
        self.assertFalse(ci.condition(follows, False, {"steps.boot.outcome": "failure"}))
        self.assertFalse(ci.condition(follows, False, {"steps.boot.outcome": "skipped"}))
        with self.assertRaises(ci.Unsupported):
            ci.condition(follows, False, {})

    def test_unknown_features_are_refused(self):
        for attempt in (lambda: ci.condition("steps.x.outputs.y != 'true'", False, {}),
                        lambda: ci.condition("always() || x == 'y'", False, {}),
                        lambda: ci.expand("${{ secrets.TOKEN }}", {}),
                        lambda: ci.matrix_rows({"strategy": {"matrix": {"m": "${{ fromJSON('[1]') }}"}}}),
                        lambda: ci.tool_path("java", "99"),
                        lambda: ci.plan_step({"uses": "actions/setup-go@x", "with": {}}, {}),
                        lambda: ci.plan_step({"run": "x", "shell": "pwsh"}, {})):
            with self.assertRaises(ci.Unsupported):
                attempt()


if __name__ == "__main__":
    unittest.main()
