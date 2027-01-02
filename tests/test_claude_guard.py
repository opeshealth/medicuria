"""The guard stops the known accidents and lets ordinary work through."""
import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("guard", Path(__file__).resolve().parents[1] / ".claude" / "hooks" / "guard.py")
guard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guard)


def bash(command):
    return guard.reason({"tool_name": "Bash", "tool_input": {"command": command}})


class GuardTest(unittest.TestCase):
    def test_refuses(self):
        for c in ["git push --force origin main", "git -c a=b push -f origin x", "docker compose -p medicuria-synthetic down -v", "docker volume rm x", "git worktree add ../x",
                  "git reset --hard HEAD~1", "git checkout -- .", "git stash", "git add docs/security/x.md", "git add -f .env", 'rm -rf "C:/Users/x y/claude/s/1/scratchpad"', 'rm -rf "$S"/*', "rm -rf $S", 'cd "$S" && rm -rf "$S/"', "rm -r /c/t/scratchpad/*",
                  'Remove-Item -Recurse -Force "C:\\t\\scratchpad\\*"', 'find "$S" -type f -delete', 'rm "/f/legacy.sql"', "Remove-Item F:\\data"]:
            self.assertTrue(bash(c), c)
        self.assertTrue(guard.reason({"tool_name": "Edit", "tool_input": {"file_path": "D:\\Medicuria\\docs\\spec\\TRACKER.md"}}))

    def test_allows(self):
        for c in ["git push -q origin fix/x", "git add -A -- . ':!docs/security' ':!docs/handover/LAUNCH-TEST-2026-12-28.md'", "docker compose up -d web", "git checkout -b fix/x", "git checkout main",
                  "git commit -m 'never run git reset --hard'", "cat > x.md <<'E'\ngit push --force\nE\n", "git restore --staged a.txt", "git stash list", 'rm -rf "$S/webtests"', 'rm -rf "C:/t/scratchpad/mine/pg"', "rm -f a.txt", 'find "$S" -type f | head', 'ls "/f/"', "rm -rf target"]:
            self.assertIsNone(bash(c), c)
        self.assertIsNone(guard.reason({"tool_name": "Write", "tool_input": {"file_path": "docs/GOAL.md"}}))


if __name__ == "__main__":
    unittest.main()
