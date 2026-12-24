# The check that every GitHub Action is pinned to a full commit hash with its version beside it: a tag or short hash fails.
# Needs no database, browser or running service.
import importlib.util, tempfile, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("check_actions_pinned", ROOT / "tools/certification/check_actions_pinned.py")
M = importlib.util.module_from_spec(spec); spec.loader.exec_module(M)
SHA = "a" * 40


class ActionsPinned(unittest.TestCase):
    def run_on(self, text):
        with tempfile.TemporaryDirectory() as d:
            (Path(d) / "w.yml").write_text(text, encoding="utf-8")
            return M.check(d)

    def test_repo_is_fully_pinned(self):
        total, bad = M.check()
        self.assertGreater(total, 0)
        self.assertEqual(bad, [])

    def test_tag_fails(self):
        self.assertEqual(len(self.run_on("steps:\n  - uses: actions/checkout@v4\n")[1]), 1)

    def test_sha_without_version_comment_fails(self):
        self.assertEqual(len(self.run_on(f"steps:\n  - uses: actions/checkout@{SHA}\n")[1]), 1)

    def test_sha_with_comment_passes_and_local_exempt(self):
        t, b = self.run_on(f"steps:\n  - uses: actions/checkout@{SHA} # v4.4.0\n  - uses: ./local\n")
        self.assertEqual((t, b), (1, []))

    def test_short_sha_fails(self):
        self.assertEqual(len(self.run_on("steps:\n  - uses: actions/checkout@abc1234 # v4.4.0\n")[1]), 1)


if __name__ == "__main__":
    unittest.main()
