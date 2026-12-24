"""Identity database manifest (services/identity/db/MANIFEST.sha256) and its verified applier
(deploy/production/commissioning/identity_db_apply.sh).

The applier runs with sh against temporary folders and a fake psql on PATH that only keeps the plan it is given.
No database is contacted: the SQL of the plan is not executed here.
"""
import hashlib
import os
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DB = ROOT / "services/identity/db"
MANIFEST = DB / "MANIFEST.sha256"
APPLY = ROOT / "deploy/production/commissioning/identity_db_apply.sh"
FAKE_PSQL = """#!/bin/sh
printf '%s\\n' "$@" > "$GAPC_OUT/args"
while [ $# -gt 0 ]; do
  if [ "$1" = "-f" ]; then cp "$2" "$GAPC_OUT/plan"; fi
  shift
done
"""


def entries():
    rows = [line.split() for line in MANIFEST.read_text(encoding="utf-8").splitlines() if line.strip() and not line.startswith("#")]
    assert all(len(row) == 4 for row in rows), rows
    return rows


def committed(path):
    # The manifest locks the committed bytes. A Windows checkout may hold CRLF copies of the same blobs.
    return path.read_bytes().replace(b"\r\n", b"\n")


class EveryUpdateRunsTheFilesAgain(unittest.TestCase):
    def test_a_file_never_narrows_a_check_that_a_later_file_widened(self):
        # identity-init.sh applies the whole list at each update. An older list of values would then refuse the rows written since.
        order = [line for line in (DB / "restore-order.txt").read_text(encoding="utf-8").split() if line.endswith(".sql")]
        seen = {}
        for name in order:
            for stmt in committed(DB / name).decode("utf-8").split(";"):
                found = re.search(r"ALTER TABLE (\S+) ADD CONSTRAINT (\w+)\s+CHECK", stmt)
                if found:
                    seen.setdefault(found.groups(), []).append((name, set(re.findall(r"'([^']*)'", stmt))))
        self.assertGreater(len(seen), 3)
        for constraint, uses in seen.items():
            for name, values in uses:
                self.assertEqual(values, uses[-1][1], f"{name}: {constraint}")


class ManifestMatchesTheRepository(unittest.TestCase):
    def test_it_lists_every_script_once_with_its_checksum(self):
        rows = entries()
        names = [row[3] for row in rows]
        self.assertEqual(sorted(names), sorted(p.name for p in DB.glob("*.sql")))
        self.assertEqual(len(names), len(set(names)))
        for digest, database, session, name in rows:
            self.assertEqual(hashlib.sha256(committed(DB / name)).hexdigest(), digest, name)
            self.assertIn(database, ("identity", "operations"))
            self.assertIn(session, ("dba", "owner"))

    def test_only_the_operations_side_script_is_kept_out_of_the_identity_database(self):
        self.assertEqual([row[3] for row in entries() if row[1] == "operations"], ["operations_workforce_grants_sync_authority_v1.sql", "operations_staff_job_holders_sync_v1.sql"])

    def assert_in_order(self, sequence, source):
        names = [row[3] for row in entries()]
        positions = [names.index(name) for name in sequence]
        self.assertEqual(positions, sorted(positions), source)

    def test_the_order_keeps_the_commissioning_document(self):
        text = (ROOT / "deploy/production/M33_AUTHORITY_COMMISSIONING.md").read_text(encoding="utf-8")
        line = next(l for l in text.splitlines() if "in this order" in l)
        sequence = re.findall(r"`([a-z0-9_]+\.sql)`", line.split("Then the two logins")[0])
        self.assertGreaterEqual(len(sequence), 10)
        self.assert_in_order(sequence, "M33_AUTHORITY_COMMISSIONING.md")

    def test_the_order_keeps_the_synthetic_identity_init(self):
        text = (ROOT / "deploy/synthetic/init/identity-init.sh").read_text(encoding="utf-8")
        loop = re.search(r"for f in ([a-z0-9_ \\\r\n]+); do", text).group(1)
        sequence = ["staff_sessions_v1.sql"] + [name + ".sql" for name in re.findall(r"[a-z0-9_]+", loop)]
        self.assertGreaterEqual(len(sequence), 12)
        self.assert_in_order(sequence, "identity-init.sh")
        # Without it a new installation would let an older grant request overwrite the rights of the person's job.
        self.assertIn("grant_request_keeps_job_v1.sql", sequence)

    def test_the_order_keeps_the_commissioning_probe_fixture(self):
        text = (ROOT / "deploy/production/tests/test_identity_db_commissioning.py").read_text(encoding="utf-8")
        sequence = re.findall(r'"([a-z0-9_]+\.sql)"', re.search(r"SCRIPTS = \((.*?)\n\)", text, re.S).group(1))
        self.assertEqual(len(sequence), 6)
        self.assert_in_order(sequence, "test_identity_db_commissioning.py")

    def test_every_script_comes_after_the_scripts_its_own_header_names(self):
        names = [row[3] for row in entries()]
        checked = 0
        for name in names:
            header = "\n".join(committed(DB / name).decode("utf-8").splitlines()[:12])
            for line in header.splitlines():
                if not re.search(r"(?i)\b(after|requires)\b", line):
                    continue
                for earlier in re.findall(r"([a-z0-9_]+\.sql)", line):
                    if earlier in names and earlier != name:
                        self.assertLess(names.index(earlier), names.index(name), f"{name} needs {earlier}")
                        checked += 1
        self.assertGreaterEqual(checked, 10)

    def test_the_required_inputs_page_names_the_manifest_and_the_tool(self):
        text = (ROOT / "deploy/production/REQUIRED_INPUTS.md").read_text(encoding="utf-8")
        self.assertIn("MANIFEST.sha256", text)
        self.assertIn("identity_db_apply.sh", text)
        self.assertNotIn("there is no ordered manifest", text)


class VerifiedApply(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="gapc-identity-")
        self.addCleanup(temp.cleanup)
        self.work = Path(temp.name)
        (self.work / "bin").mkdir()
        (self.work / "out").mkdir()
        psql = self.work / "bin" / "psql"
        psql.write_text(FAKE_PSQL, encoding="utf-8", newline="\n")
        psql.chmod(0o755)
        self.db = self.work / "db"
        self.db.mkdir()
        self.rows = []
        for database, session, name in (("identity", "dba", "first_v1.sql"), ("identity", "owner", "second_v1.sql"),
                                        ("identity", "owner", "third_v1.sql"), ("operations", "owner", "other_side_v1.sql")):
            body = f"BEGIN;\nSELECT '{name}';\nCOMMIT;\n".encode()
            (self.db / name).write_bytes(body)
            self.rows.append([hashlib.sha256(body).hexdigest(), database, session, name])
        self.write_manifest()

    def write_manifest(self):
        text = "# fixture\n\n" + "".join(" ".join(row) + "\n" for row in self.rows)
        (self.db / "MANIFEST.sha256").write_text(text, encoding="utf-8", newline="\n")

    def run_tool(self, *arguments, directory=None, **extra):
        inherited = {k: v for k, v in os.environ.items() if not k.startswith(("PG", "MEDICURIA_IDENTITY_"))}
        env = {**inherited, "PATH": str(self.work / "bin") + os.pathsep + os.environ["PATH"],
               "MEDICURIA_IDENTITY_DB_DIR": Path(directory or self.db).as_posix(), "GAPC_OUT": (self.work / "out").as_posix(), **extra}
        for name in ("plan", "args"):
            (self.work / "out" / name).unlink(missing_ok=True)
        return subprocess.run(["sh", APPLY.as_posix(), *arguments], env=env, capture_output=True, text=True, timeout=120)

    def contacted(self):
        return (self.work / "out" / "args").exists()

    def plan(self):
        return (self.work / "out" / "plan").read_text(encoding="utf-8")

    def refused(self, result, text):
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("REFUSED", result.stderr)
        self.assertIn(text, result.stderr)
        self.assertFalse(self.contacted())

    def test_verify_passes_without_a_database(self):
        result = self.run_tool("verify")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("verified 4 identity database files", result.stdout)
        self.assertFalse(self.contacted())

    def test_the_committed_scripts_verify_against_the_committed_manifest(self):
        copy = self.work / "committed"
        copy.mkdir()
        for path in DB.iterdir():
            (copy / path.name).write_bytes(committed(path))
        result = self.run_tool("verify", directory=copy)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn(f"verified {len(entries())} identity database files", result.stdout)

    def test_a_changed_file_is_refused_in_every_mode(self):
        (self.db / "second_v1.sql").write_bytes(b"BEGIN;\nSELECT 'tampered';\nCOMMIT;\n")
        for arguments in (("verify",), ("apply",), ("baseline", "first_v1.sql")):
            result = self.run_tool(*arguments, PGDATABASE="identity_db", MEDICURIA_IDENTITY_OWNER_ROLE="fixture_owner",
                                   MEDICURIA_IDENTITY_BASELINE_CONFIRM="identity_db")
            self.refused(result, "checksum mismatch: second_v1.sql")

    def test_a_missing_file_is_refused(self):
        (self.db / "third_v1.sql").unlink()
        self.refused(self.run_tool("apply", PGDATABASE="identity_db", MEDICURIA_IDENTITY_OWNER_ROLE="fixture_owner"),
                     "listed file is missing: third_v1.sql")

    def test_a_script_that_is_not_in_the_manifest_is_refused(self):
        (self.db / "unreviewed_v1.sql").write_text("SELECT 1;\n", encoding="utf-8")
        self.refused(self.run_tool("verify"), "file is not in the manifest: unreviewed_v1.sql")

    def test_a_malformed_or_repeated_manifest_line_is_refused(self):
        good = [list(row) for row in self.rows]
        for bad, message in (([["not-a-digest", "identity", "dba", "first_v1.sql"]], "malformed manifest line"),
                             ([good[0], good[0]], "file listed twice in the manifest: first_v1.sql"),
                             ([[good[0][0], "elsewhere", "dba", "first_v1.sql"]], "malformed manifest line"),
                             ([[good[0][0], "identity", "dba", "../escape.sql"]], "malformed manifest line")):
            self.rows = bad
            self.write_manifest()
            self.refused(self.run_tool("verify"), message)

    def test_a_missing_manifest_or_an_unknown_mode_is_refused(self):
        self.refused(self.run_tool("migrate"), "usage")
        (self.db / "MANIFEST.sha256").unlink()
        self.refused(self.run_tool("verify"), "manifest missing")

    def test_apply_plans_the_identity_files_in_manifest_order_with_receipts(self):
        result = self.run_tool("apply", PGDATABASE="identity_db", MEDICURIA_IDENTITY_OWNER_ROLE="fixture_owner")
        self.assertEqual(result.returncode, 0, result.stderr)
        plan = self.plan()
        positions = [plan.index(f"\\set file '{name}'") for name in ("first_v1.sql", "second_v1.sql", "third_v1.sql")]
        self.assertEqual(positions, sorted(positions))
        self.assertLess(plan.index("pg_advisory_lock"), positions[0])
        self.assertNotIn("other_side_v1.sql", plan)
        for digest, database, session, name in self.rows[:3]:
            block = plan[plan.index(f"\\set file '{name}'"):].split("\\endif\n\\set file")[0]
            self.assertIn(f"\\set checksum '{digest}'", block)
            self.assertIn("checksum differs from the recorded version", block)
            self.assertIn(f"\\i '{self.db.as_posix()}/{name}'", block)
            self.assertEqual('SET ROLE "fixture_owner";' in block, session == "owner", name)
            self.assertLess(block.index("\\i '"), block.index("RESET ROLE;"))
            self.assertLess(block.index("RESET ROLE;"), block.index("VALUES (:'file',:'checksum','applied')"))
        self.assertIn("ON_ERROR_STOP=1", (self.work / "out" / "args").read_text(encoding="utf-8").split("\n"))
        self.assertNotRegex(plan, r"(?i)\b(DROP|TRUNCATE|DELETE)\b")

    def test_apply_can_be_limited_to_named_files(self):
        result = self.run_tool("apply", "third_v1.sql", PGDATABASE="identity_db", MEDICURIA_IDENTITY_OWNER_ROLE="fixture_owner")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(re.findall(r"\\set file '([^']+)'", self.plan()), ["third_v1.sql"])

    def test_apply_refuses_without_a_database_name_or_an_owner_role(self):
        result = self.run_tool("apply", MEDICURIA_IDENTITY_OWNER_ROLE="fixture_owner")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("PGDATABASE", result.stderr)
        self.assertFalse(self.contacted())
        self.refused(self.run_tool("apply", PGDATABASE="identity_db"), "MEDICURIA_IDENTITY_OWNER_ROLE is required")
        self.refused(self.run_tool("apply", PGDATABASE="identity_db", MEDICURIA_IDENTITY_OWNER_ROLE='x"; RESET ROLE; --'),
                     "must be a plain role name")

    def test_apply_refuses_the_script_of_another_database_and_an_unknown_name(self):
        common = {"PGDATABASE": "identity_db", "MEDICURIA_IDENTITY_OWNER_ROLE": "fixture_owner"}
        self.refused(self.run_tool("apply", "other_side_v1.sql", **common), "belongs to another database")
        self.refused(self.run_tool("apply", "nowhere_v1.sql", **common), "not in the manifest: nowhere_v1.sql")

    def test_baseline_needs_names_and_the_confirmation_and_runs_no_script(self):
        self.refused(self.run_tool("baseline", PGDATABASE="identity_db", MEDICURIA_IDENTITY_BASELINE_CONFIRM="identity_db"),
                     "baseline needs the file names")
        self.refused(self.run_tool("baseline", "first_v1.sql", PGDATABASE="identity_db"), "MEDICURIA_IDENTITY_BASELINE_CONFIRM")
        self.refused(self.run_tool("baseline", "first_v1.sql", PGDATABASE="identity_db", MEDICURIA_IDENTITY_BASELINE_CONFIRM="other"),
                     "MEDICURIA_IDENTITY_BASELINE_CONFIRM")
        result = self.run_tool("baseline", "first_v1.sql", "second_v1.sql", PGDATABASE="identity_db",
                               MEDICURIA_IDENTITY_BASELINE_CONFIRM="identity_db")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("BASELINE requested for database identity_db", result.stderr)
        plan = self.plan()
        self.assertEqual(re.findall(r"\\set file '([^']+)'", plan), ["first_v1.sql", "second_v1.sql"])
        self.assertNotIn("\\i ", plan)
        self.assertNotIn("SET ROLE", plan)
        self.assertEqual(plan.count("'baseline');"), 2)
        self.assertEqual(plan.count("checksum differs from the recorded version"), 2)


if __name__ == "__main__":
    if not shutil.which("sh") or not shutil.which("sha256sum"):
        raise SystemExit("sh and sha256sum are required")
    unittest.main()
