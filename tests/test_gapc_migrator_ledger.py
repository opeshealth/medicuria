"""Ledger guards of the production migrator (deploy/production/images/migrator/migrate.sh).

Runs the real script with sh against temporary service folders and a fake psql on PATH that only keeps the plan it is given.
No database is contacted, so this proves what the script refuses before the database and what it sends to it. The SQL of the
two in-database guards (missing file, out of order) is executed only by deploy/production/tests/sedm_migrator_pg18.py.
"""
import os
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = Path(os.environ.get("GAPC_MIGRATE_SH") or ROOT / "deploy/production/images/migrator/migrate.sh")
FAKE_PSQL = """#!/bin/sh
printf '%s\\n' "$@" > "$GAPC_OUT/args"
while [ $# -gt 0 ]; do
  if [ "$1" = "-f" ]; then cp "$2" "$GAPC_OUT/plan"; fi
  shift
done
"""


class MigratorLedgerGuards(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="gapc-migrator-")
        self.addCleanup(temp.cleanup)
        self.work = Path(temp.name)
        (self.work / "bin").mkdir()
        (self.work / "out").mkdir()
        psql = self.work / "bin" / "psql"
        psql.write_text(FAKE_PSQL, encoding="utf-8", newline="\n")
        psql.chmod(0o755)
        (self.work / "pw").write_text("not-a-real-password\n", encoding="utf-8")
        self.services = self.work / "services"

    def files(self, names, service="svc-core"):
        for name in names:
            sub = "runtime-authority" if name.startswith("R") else "migration"
            path = self.services / service / "db" / sub / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(f"CREATE TABLE t_{name[:4].lower()}(id int);\n", encoding="utf-8", newline="\n")

    def migrate(self, service="svc-core", services=None, **extra):
        inherited = {k: v for k, v in os.environ.items() if k != "MEDICURIA_MIGRATOR_ALLOW_OUT_OF_ORDER"}
        env = {**inherited, "PATH": str(self.work / "bin") + os.pathsep + os.environ["PATH"],
               "PGHOST": "nowhere.invalid", "PGUSER": "fixture", "PGDATABASE": "fixture",
               "MEDICURIA_SERVICE_DIR": service, "MEDICURIA_RUNTIME_ROLE": "fixture_runtime",
               "MEDICURIA_MIGRATOR_PASSWORD_FILE": (self.work / "pw").as_posix(),
               "MEDICURIA_MIGRATOR_SERVICES_ROOT": Path(services or self.services).as_posix(),
               "GAPC_OUT": (self.work / "out").as_posix(), **extra}
        for name in ("plan", "args"):
            (self.work / "out" / name).unlink(missing_ok=True)
        return subprocess.run(["sh", SCRIPT.as_posix()], env=env, capture_output=True, text=True, timeout=300)

    def test_a_file_that_asks_for_it_shares_one_transaction_with_its_overlay(self):
        self.files(["V1__a.sql", "V20__pair.sql", "V30__c.sql", "R1__a.sql", "R20__pair.sql", "R30__c.sql"])
        pair = self.services / "svc-core/db/migration/V20__pair.sql"
        pair.write_text("-- Apply R20 straight after this file: a reason.\nCREATE TABLE t(id int);\n", encoding="utf-8", newline="\n")
        self.assertEqual(self.migrate().returncode, 0)
        steps = re.findall(r"^ *(BEGIN;|COMMIT;|\\set migration '\w[\w-]*/([VR]\d+))", self.plan(), re.M)
        names = [name or word for word, name in steps]
        self.assertEqual([n for n in names if n[0] in "VR"], ["V1", "R1", "V20", "R20", "V30", "R30"])
        at = names.index("V20")
        self.assertEqual(names[at - 1:at + 3], ["BEGIN;", "V20", "R20", "COMMIT;"])
        (self.services / "svc-core/db/runtime-authority/R20__pair.sql").unlink()
        refused = self.migrate()
        self.assertNotEqual(refused.returncode, 0)
        self.assertIn("needs its R20", refused.stderr)

    def plan(self):
        return (self.work / "out" / "plan").read_text(encoding="utf-8")

    def contacted(self):
        return (self.work / "out" / "args").exists()

    def test_a_busy_table_is_waited_for_shortly_and_tried_again(self):
        self.files(["V1__a.sql"])
        (self.work / "bin" / "psql").write_text(
            "#!/bin/sh\ncp \"$(eval echo \\${$#})\" \"$GAPC_OUT/plan\"\necho x >> \"$GAPC_OUT/tries\"\n"
            "[ $(wc -l < \"$GAPC_OUT/tries\") -ge ${GAPC_FREE_AT:-2} ] || { echo \"ERROR: ${GAPC_ERROR:-canceling statement due to lock timeout}\" >&2; exit 3; }\n",
            encoding="utf-8", newline="\n")
        (self.work / "bin" / "sleep").write_text("#!/bin/sh\n", encoding="utf-8", newline="\n")
        (self.work / "bin" / "sleep").chmod(0o755)
        tries = self.work / "out" / "tries"
        self.assertEqual(self.migrate().returncode, 0)
        self.assertEqual(len(tries.read_text().split()), 2)
        self.assertIn("SET lock_timeout='10s';", self.plan())
        for error, times in (("canceling statement due to lock timeout", 3), ("column does not exist", 1)):
            tries.unlink()
            self.assertNotEqual(self.migrate(GAPC_FREE_AT="9", GAPC_ERROR=error).returncode, 0)
            self.assertEqual(len(tries.read_text().split()), times, error)

    def test_two_files_with_one_version_are_refused_before_the_database(self):
        self.files(["V001__a.sql", "V007__first.sql", "V007__second.sql"])
        result = self.migrate()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("REFUSED: duplicate migration version", result.stderr)
        self.assertIn("migration/V007__first.sql", result.stderr)
        self.assertIn("migration/V007__second.sql", result.stderr)
        self.assertFalse(self.contacted())

    def test_a_duplicate_hidden_by_zero_padding_is_refused(self):
        self.files(["V7__short.sql", "V007__padded.sql"])
        result = self.migrate()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("migration/V7__short.sql", result.stderr)
        self.assertIn("migration/V007__padded.sql", result.stderr)
        self.assertFalse(self.contacted())

    def test_duplicate_overlay_versions_are_refused(self):
        self.files(["V001__a.sql", "R002__x.sql", "R002__y.sql"])
        result = self.migrate()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("runtime-authority/R002__x.sql", result.stderr)
        self.assertFalse(self.contacted())

    def test_a_migration_and_an_overlay_may_share_a_number(self):
        self.files(["V001__a.sql", "R001__grants.sql"])
        result = self.migrate()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertTrue(self.contacted())

    def test_the_plan_checks_the_ledger_before_it_applies_anything(self):
        self.files(["V001__a.sql", "V002__b.sql", "R001__grants.sql"])
        result = self.migrate()
        self.assertEqual(result.returncode, 0, result.stderr)
        plan = self.plan()
        for name in ("migration/V001__a.sql", "migration/V002__b.sql", "runtime-authority/R001__grants.sql"):
            self.assertIn(f"INSERT INTO pg_temp.medicuria_present VALUES ('{name}'", plan)
        lock = plan.index("pg_advisory_lock")
        missing = plan.index("applied migration file is missing from this release")
        late = plan.index("out-of-order migration, a higher version is already applied")
        first_apply = plan.index("\\echo applying")
        self.assertLess(lock, missing)
        self.assertLess(missing, late)
        self.assertLess(late, first_apply)
        # Both guards stop the run: each refusal is followed by a raised exception under ON_ERROR_STOP.
        self.assertEqual(plan[:first_apply].count("RAISE EXCEPTION"), 4)  # runtime role, missing file, out of order, first checksum
        args = (self.work / "out" / "args").read_text(encoding="utf-8").split("\n")
        self.assertIn("ON_ERROR_STOP=1", args)
        self.assertIn("allow_out_of_order=", args)

    def test_files_are_applied_in_numeric_version_order(self):
        self.files(["V9__nine.sql", "V10__ten.sql", "V100__hundred.sql", "R001__grants.sql"])
        result = self.migrate()
        self.assertEqual(result.returncode, 0, result.stderr)
        plan = self.plan()
        order = [plan.index(f"\\set migration '{name}'") for name in (
            "migration/V9__nine.sql", "migration/V10__ten.sql", "migration/V100__hundred.sql",
            "runtime-authority/R001__grants.sql")]
        self.assertEqual(order, sorted(order))

    def test_the_override_names_files_is_logged_and_reaches_the_plan(self):
        self.files(["V001__late.sql", "V002__b.sql"])
        result = self.migrate(MEDICURIA_MIGRATOR_ALLOW_OUT_OF_ORDER="migration/V001__late.sql")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("OVERRIDE requested", result.stderr)
        self.assertIn("migration/V001__late.sql", result.stderr)
        args = (self.work / "out" / "args").read_text(encoding="utf-8").split("\n")
        self.assertIn("allow_out_of_order=migration/V001__late.sql", args)
        plan = self.plan()
        self.assertIn("string_to_array(:'allow_out_of_order', ',')", plan)
        self.assertIn("OVERRIDE used", plan)

    def test_an_override_that_is_not_a_list_of_file_names_is_refused(self):
        self.files(["V001__a.sql"])
        for value in ("1'; DROP TABLE x; --", "true or false", "*"):
            result = self.migrate(MEDICURIA_MIGRATOR_ALLOW_OUT_OF_ORDER=value)
            self.assertNotEqual(result.returncode, 0, value)
            self.assertIn("REFUSED: MEDICURIA_MIGRATOR_ALLOW_OUT_OF_ORDER", result.stderr)
            self.assertFalse(self.contacted())

    def test_an_unsupported_file_name_still_stops_the_run(self):
        self.files(["V001__a.sql", "V002__has space.sql"])
        result = self.migrate()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("REFUSED: unsupported migration filename", result.stderr)
        self.assertFalse(self.contacted())

    def test_a_service_without_files_is_refused(self):
        (self.services / "svc-core" / "db" / "migration").mkdir(parents=True)
        result = self.migrate()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("REFUSED: no migrations found", result.stderr)
        self.assertFalse(self.contacted())

    def test_every_service_of_the_repository_passes_the_guards_and_plans_every_file(self):
        services = sorted(p.parent.parent.name for p in (ROOT / "services").glob("*/db/migration") if p.is_dir())
        self.assertGreater(len(services), 15)
        for service in services:
            source = ROOT / "services" / service / "db"
            numeric = lambda p: (int(re.match(r"[VR](\d+)", p.name).group(1)), p.name)
            names = [f"migration/{p.name}" for p in sorted((source / "migration").glob("V[0-9]*.sql"), key=numeric)]
            names += [f"runtime-authority/{p.name}" for p in sorted((source / "runtime-authority").glob("R[0-9]*.sql"), key=numeric)]
            # A pair (the line in the V file, or apply-together.txt) goes in one transaction, after every lower number and before every higher one.
            listed = source / "apply-together.txt"
            pairs = {int(n) for n in re.findall(r"(?m)^(\d+)\s*$", listed.read_text(encoding="utf-8"))} if listed.exists() else set()
            pairs |= {numeric(p)[0] for p in (source / "migration").glob("V[0-9]*.sql")
                      if re.search(rf"(?m)^-- Apply R{numeric(p)[0]} straight after this file", p.read_text(encoding="utf-8"))}
            number = lambda name: int(re.search(r"/[VR](\d+)", name).group(1))
            names.sort(key=lambda name: sum(2 if number(name) > n else number(name) == n for n in pairs))
            result = self.migrate(service=service, services=ROOT / "services")
            self.assertEqual(result.returncode, 0, f"{service}: {result.stderr}")
            plan = self.plan()
            # The plan follows the version number, not the file name: V140 comes before V1060.
            self.assertEqual([line.split("'")[1] for line in plan.splitlines() if line.startswith("\\set migration ")], names, service)
            self.assertEqual(plan.count("\nBEGIN;") + plan.count("\n  BEGIN;"), len(names) - len(pairs), service)


if __name__ == "__main__":
    if not shutil.which("sh") or not shutil.which("sha256sum"):
        raise SystemExit("sh and sha256sum are required")
    unittest.main()
