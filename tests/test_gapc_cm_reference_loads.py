"""Cameroon 2026 reference loads (services/clinical-content-core/db/reference).

They read a staging schema that this repository does not create, so they must stay out of every migration glob, and the page
beside them must keep saying exactly what they need. Source and script checks only; no database is contacted.
"""
import os
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DB = ROOT / "services/clinical-content-core/db"
REFERENCE = DB / "reference"
STAGING = "medicuria_cm_ref_20261206"
MIGRATE = ROOT / "deploy/production/images/migrator/migrate.sh"
FAKE_PSQL = """#!/bin/sh
while [ $# -gt 0 ]; do
  if [ "$1" = "-f" ]; then cp "$2" "$GAPC_OUT/plan"; fi
  shift
done
"""


def loads():
    return sorted(REFERENCE.glob("*.sql"))


class ReferenceLoadsStayOutOfTheMigrator(unittest.TestCase):
    def test_the_five_loads_are_still_here_and_all_read_the_staging_schema(self):
        names = [p.name for p in loads()]
        self.assertEqual(len(names), 5, names)
        for path in loads():
            self.assertRegex(path.name, r"^cm_[a-z_]+_2026_load\.sql$")
            self.assertIn(STAGING + ".", path.read_text(encoding="utf-8"))

    def test_no_load_file_has_a_migration_name_or_sits_in_a_migration_folder(self):
        for path in REFERENCE.iterdir():
            self.assertNotRegex(path.name, r"^[VR][0-9]", path.name)
        for folder in ("migration", "runtime-authority"):
            for path in (DB / folder).glob("*"):
                text = path.read_text(encoding="utf-8")
                self.assertNotIn(STAGING, text, path.name)
                self.assertNotRegex(path.name, r"^cm_.*_load\.sql$")

    def test_no_migration_of_any_service_depends_on_the_staging_schema(self):
        for path in list((ROOT / "services").glob("*/db/migration/*.sql")) + list((ROOT / "services").glob("*/db/runtime-authority/*.sql")):
            self.assertNotIn(STAGING, path.read_text(encoding="utf-8", errors="replace"), path.as_posix())

    def test_the_two_appliers_only_take_numbered_files_of_the_two_migration_folders(self):
        migrate = MIGRATE.read_text(encoding="utf-8")
        init = (ROOT / "deploy/synthetic/init/db-init.sh").read_text(encoding="utf-8")
        self.assertIn('for f in "$ROOT"/migration/V[0-9]*.sql "$ROOT"/runtime-authority/R[0-9]*.sql; do', migrate)
        # Numeric version order (sort -V), the same order the production migrator plans: V140 before V1060.
        self.assertIn("for f in $(printf '%s\\n' /services/\"$svc\"/db/migration/V[0-9]*.sql | sort -V) "
                      "$(printf '%s\\n' /services/\"$svc\"/db/runtime-authority/R[0-9]*.sql | sort -V); do", init)
        for source in (migrate, init):
            self.assertNotIn("db/reference", source)
            self.assertNotIn("/reference/", source)

    def test_the_production_migrator_plans_no_load_file_for_this_service(self):
        with tempfile.TemporaryDirectory(prefix="gapc-cm-") as temp:
            work = Path(temp)
            (work / "bin").mkdir()
            psql = work / "bin" / "psql"
            psql.write_text(FAKE_PSQL, encoding="utf-8", newline="\n")
            psql.chmod(0o755)
            (work / "pw").write_text("not-a-real-password\n", encoding="utf-8")
            env = {**os.environ, "PATH": str(work / "bin") + os.pathsep + os.environ["PATH"], "GAPC_OUT": work.as_posix(),
                   "PGHOST": "nowhere.invalid", "PGUSER": "fixture", "PGDATABASE": "fixture",
                   "MEDICURIA_SERVICE_DIR": "clinical-content-core", "MEDICURIA_RUNTIME_ROLE": "fixture_runtime",
                   "MEDICURIA_MIGRATOR_PASSWORD_FILE": (work / "pw").as_posix(),
                   "MEDICURIA_MIGRATOR_SERVICES_ROOT": (ROOT / "services").as_posix()}
            result = subprocess.run(["sh", MIGRATE.as_posix()], env=env, capture_output=True, text=True, timeout=300)
            self.assertEqual(result.returncode, 0, result.stderr)
            plan = (work / "plan").read_text(encoding="utf-8")
        planned = re.findall(r"\\set migration '([^']+)'", plan)
        self.assertEqual(planned, [f"migration/{p.name}" for p in sorted((DB / "migration").glob("V[0-9]*.sql"))])
        self.assertNotIn(STAGING, plan)
        self.assertNotIn("_2026_load", plan)

    def test_nothing_under_the_service_database_folder_or_deploy_creates_the_staging_schema(self):
        # When the owner adds the staging DDL, this fails on purpose: update the page beside the loads in the same change.
        for base in (DB, ROOT / "deploy"):
            for path in base.rglob("*"):
                if path.is_file() and path.suffix in {".sql", ".sh"} and path.parent != REFERENCE:
                    self.assertNotIn(STAGING, path.read_text(encoding="utf-8", errors="replace"), path.as_posix())

    def test_the_page_lists_every_load_file_and_every_staging_table_it_reads(self):
        page = (REFERENCE / "README.md").read_text(encoding="utf-8")
        self.assertIn("MEDICURIA_Cameroon_Reference.sql", page)
        self.assertIn("Do not invent", page)
        for path in loads():
            row = next((line for line in page.splitlines() if line.startswith(f"| `{path.name}`")), None)
            self.assertIsNotNone(row, path.name)
            tables = sorted(set(re.findall(STAGING + r"\.([a-z_]+)", path.read_text(encoding="utf-8"))))
            self.assertEqual(sorted(re.findall(r"`([a-z_]+)`", row.split("|")[2])), tables, path.name)


if __name__ == "__main__":
    if not shutil.which("sh") or not shutil.which("sha256sum"):
        raise SystemExit("sh and sha256sum are required")
    unittest.main()
