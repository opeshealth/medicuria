"""FORCE row security check of the synthetic database init (deploy/synthetic/init/force-rls-check.sh, called by db-init.sh).

Runs the real helper with sh and a fake psql on PATH that answers with a fixed table list. No database is contacted.
"""
import os
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INIT = ROOT / "deploy/synthetic/init"
CHECK = INIT / "force-rls-check.sh"
ALLOW = INIT / "force-rls-allowlist.txt"
FAKE_PSQL = """#!/bin/sh
printf '%s\\n' "$@" > "$GAPC_OUT/args"
[ -z "${GAPC_PSQL_FAIL:-}" ] || { echo "psql: connection refused" >&2; exit 2; }
cat "$GAPC_OUT/tables"
"""


class ForceRowSecurityCheck(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="gapc-force-rls-")
        self.addCleanup(temp.cleanup)
        self.work = Path(temp.name)
        (self.work / "bin").mkdir()
        psql = self.work / "bin" / "psql"
        psql.write_text(FAKE_PSQL, encoding="utf-8", newline="\n")
        psql.chmod(0o755)
        self.allow = self.work / "allow.txt"
        self.allow.write_text("# reason: fixture\nsvc-core medicuria_svc_fence.m39_cell_route_fence\n", encoding="utf-8")

    def check(self, tables, service="svc-core", mode=None, **extra):
        (self.work / "tables").write_text("".join(t + "\n" for t in tables), encoding="utf-8", newline="\n")
        env = {**os.environ, "PATH": str(self.work / "bin") + os.pathsep + os.environ["PATH"],
               "GAPC_OUT": self.work.as_posix(), "MEDICURIA_FORCE_RLS_ALLOWLIST": self.allow.as_posix(), **extra}
        env.pop("MEDICURIA_FORCE_RLS_ENFORCE", None)
        if mode is not None:
            env["MEDICURIA_FORCE_RLS_ENFORCE"] = mode
        return subprocess.run(["sh", CHECK.as_posix(), service, "svc_db"], env=env, capture_output=True, text=True, timeout=60)

    def test_no_unforced_table_passes(self):
        result = self.check([])
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("tables_without_force_rls=0 allow_listed=0 mode=strict", result.stdout)

    def test_an_unlisted_table_fails_by_default_and_is_named(self):
        result = self.check(["medicuria_svc.patients", "public.visits"])
        self.assertEqual(result.returncode, 1)
        self.assertIn("NO FORCE RLS svc-core medicuria_svc.patients", result.stderr)
        self.assertIn("NO FORCE RLS svc-core public.visits", result.stderr)
        self.assertIn("tables_without_force_rls=2", result.stdout)

    def test_an_allow_listed_table_passes_and_is_counted(self):
        result = self.check(["medicuria_svc_fence.m39_cell_route_fence"])
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("tables_without_force_rls=0 allow_listed=1", result.stdout)

    def test_the_allow_list_is_per_service(self):
        result = self.check(["medicuria_svc_fence.m39_cell_route_fence"], service="other-core")
        self.assertEqual(result.returncode, 1)
        self.assertIn("NO FORCE RLS other-core medicuria_svc_fence.m39_cell_route_fence", result.stderr)

    def test_report_mode_names_the_tables_and_warns_but_passes(self):
        result = self.check(["public.visits"], mode="report")
        self.assertEqual(result.returncode, 0)
        self.assertIn("NO FORCE RLS svc-core public.visits", result.stderr)
        self.assertIn("WARNING", result.stderr)
        self.assertIn("tables_without_force_rls=1 allow_listed=0 mode=report", result.stdout)

    def test_an_unknown_mode_is_refused(self):
        for mode in ("off", "0", "false", ""):
            result = self.check(["public.visits"], mode=mode)
            if mode == "":  # an empty value is the same as unset: strict
                self.assertEqual(result.returncode, 1)
                continue
            self.assertEqual(result.returncode, 2, mode)
            self.assertIn("REFUSED: MEDICURIA_FORCE_RLS_ENFORCE", result.stderr)

    def test_a_failed_query_fails_in_both_modes(self):
        for mode in ("strict", "report"):
            result = self.check([], mode=mode, GAPC_PSQL_FAIL="1")
            self.assertEqual(result.returncode, 2, mode)
            self.assertIn("REFUSED: could not read row security", result.stderr)

    def test_a_missing_allow_list_is_refused(self):
        self.allow.unlink()
        self.assertEqual(self.check([]).returncode, 2)

    def test_the_query_covers_public_and_partitioned_tables_and_changes_nothing(self):
        self.check([])
        query = (self.work / "args").read_text(encoding="utf-8")
        self.assertIn("n.nspname = 'public'", query)
        self.assertIn("n.nspname LIKE 'medicuria%'", query)
        self.assertIn("c.relkind IN ('r','p')", query)
        self.assertIn("NOT (c.relrowsecurity AND c.relforcerowsecurity)", query)
        self.assertNotRegex(query, r"(?i)\b(ALTER|DROP|UPDATE|DELETE|INSERT|GRANT|CREATE)\b")

    def test_db_init_fails_on_the_check_and_no_longer_only_prints_a_count(self):
        source = (INIT / "db-init.sh").read_text(encoding="utf-8")
        self.assertRegex(source, r'norls=\$\(sh "\$\(dirname "\$0"\)/force-rls-check\.sh" "\$svc" "\$db"\) \|\| \{.*ok=no; rc=1; \}')
        self.assertNotIn("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind IN ('r','p') AND n.nspname LIKE 'medicuria%'", source)
        self.assertTrue(source.rstrip().endswith("exit $rc"))

    def test_the_synthetic_stack_reports_and_everything_else_is_strict(self):
        compose = (ROOT / "deploy/synthetic/compose.yaml").read_text(encoding="utf-8")
        self.assertIn("MEDICURIA_FORCE_RLS_ENFORCE: ${MEDICURIA_FORCE_RLS_ENFORCE:-report}", compose)
        self.assertIn("mode=${MEDICURIA_FORCE_RLS_ENFORCE:-strict}", CHECK.read_text(encoding="utf-8"))

    def test_every_allow_listed_table_is_a_documented_fence_table_enabled_without_force_by_its_own_service(self):
        entries = [line.split() for line in ALLOW.read_text(encoding="utf-8").splitlines() if line.strip() and not line.startswith("#")]
        self.assertGreater(len(entries), 30)
        self.assertEqual(len(entries), len({tuple(e) for e in entries}))
        documented = re.compile(r"(ENABLE without FORCE: the owner-run functions below must read these rows|As in V145: no policy and no grant)")
        for entry in entries:
            self.assertEqual(len(entry), 2, entry)
            service, table = entry
            self.assertRegex(table, r"^(public|medicuria_[a-z_]+_fence)\.m39_cell_(route_fence|write_mode)$")
            sources = sorted((ROOT / "services" / service / "db" / "migration").glob("V[0-9]*.sql"))
            texts = [p.read_text(encoding="utf-8") for p in sources]
            owner = [t for t in texts if f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;" in t]
            self.assertEqual(len(owner), 1, entry)
            self.assertRegex(owner[0], documented, entry)
            self.assertFalse(any(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY" in t for t in texts), entry)


if __name__ == "__main__":
    if not shutil.which("sh"):
        raise SystemExit("sh is required")
    unittest.main()
