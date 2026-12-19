#!/usr/bin/env python3
"""Exercise the existing production migrator on disposable PostgreSQL 18.6.

No published ports, no internet network, no existing database or volume mounts.
All rows are synthetic. This validates migrator/role/RLS behavior, not deployment
qualification, identity acceptance, high availability or clinical authorization.
"""

import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import os
import re
import runpy
from pathlib import Path
import secrets
import subprocess
import tempfile
import time


ROOT = Path(__file__).resolve().parents[3]
IMAGE = "postgres@sha256:e3d24f6906d0760bf4da0dae872415391ededefad23fd471c47dc53b0ddf3c42"
CELL_A = "11111111-1111-4111-8111-111111111111"
CELL_B = "22222222-2222-4222-8222-222222222222"
FACILITY = "33333333-3333-4333-8333-333333333333"
ACTOR = "44444444-4444-4444-8444-444444444444"


def command(arguments, *, input_text=None, allowed_failure=False):
    result = subprocess.run(arguments, input=input_text, capture_output=True, text=True, timeout=180)
    if result.returncode and not allowed_failure:
        # The invocation can include ephemeral credentials. Never print its argv.
        # psql echoes the whole failing file after its ERROR line, so name the ERROR lines first, then the tail.
        errors = "\n".join(line for line in result.stderr.splitlines() if line.lstrip().startswith(("ERROR", "psql:", "REFUSED")))[:1500]
        raise RuntimeError("disposable integration command failed: " + errors + "\n...\n" + result.stderr[-1000:])
    return result


def service_databases(all_services):
    if not all_services:
        return {"analytics-core": ("analytics", "medicuria_analytics_runtime")}, ""
    chart_file = "deploy/production/chart/medicuria/templates/_helpers.tpl"
    source = (ROOT / chart_file).read_text(encoding="utf-8")
    inventory = runpy.run_path(str(ROOT / "tools/deployment-manager/inventory/scan.py"))
    services = {name: (entry["db"], entry["role"])
                for name, entry in inventory["registry"]({chart_file: source}).items()}
    # clinical-core is configured separately from the chart's service and worker registries.
    services["clinical-core"] = ("clinical", "medicuria_clinical_runtime")
    helpers = re.search(r'{{- define "medicuria.helperRoles" -}}([^{}]+){{- end -}}', source)
    if not helpers or not {"analytics-core", "analytics-feed", "audit-relay"} <= services.keys():
        raise RuntimeError("chart database or helper role declarations are incomplete")
    return services, helpers.group(1).strip()


def probe(all_services=False) -> dict:
    name = "medicuria-sedm-migrator-" + secrets.token_hex(6)
    services, helpers = service_databases(all_services)
    credentials = {"postgres": secrets.token_hex(24)}
    manifest = []
    for database, runtime in services.values():
        migrator = "medicuria_" + database + "_migrator"
        credentials[migrator] = secrets.token_hex(24)
        credentials[runtime] = secrets.token_hex(24)
        manifest.append("|".join(("medicuria_" + database, migrator, runtime)))
    dispatcher = "medicuria_outbox_dispatcher"
    if "clinical-core" in services:
        # The line the chart adds when bedProjection.enabled is true.
        credentials[dispatcher] = secrets.token_hex(24)
        manifest.append("|".join(("medicuria_clinical", "medicuria_clinical_migrator", dispatcher)))

    def execute(arguments, environment=None, **options):
        flags = ["--interactive"] if options.get("input_text") is not None else []
        for key, value in (environment or {}).items():
            flags += ["--env", key + "=" + value]
        return command(["docker", "exec", *flags, name, *arguments], **options)

    def sql(query, user="postgres", database="medicuria_analytics", allowed_failure=False):
        return execute(["psql", "-X", "-A", "-t", "-q", "-v", "ON_ERROR_STOP=1", "-h", "127.0.0.1", "-U", user, "-d", database, "-c", query], {"PGPASSWORD": credentials[user]}, allowed_failure=allowed_failure)

    try:
        mounts = []
        for relative in ["deploy/production/images/migrator", *(f"services/{service}/db" for service in services)]:
            mounts += ["--mount", f"type=bind,source={ROOT / relative},target=/opt/medicuria/{relative},readonly"]
        command(["docker", "run", "--detach", "--name", name, "--network", "none",
                 "--env", "POSTGRES_PASSWORD=" + credentials["postgres"], *mounts, IMAGE])
        for _ in range(90):
            if execute(["pg_isready", "-h", "127.0.0.1", "-U", "postgres"], allowed_failure=True).returncode == 0:
                break
            time.sleep(1)
        else:
            raise RuntimeError("disposable PostgreSQL did not become ready")
        version = sql("SHOW server_version;", database="postgres").stdout.strip()
        if not version.startswith("18.6"):
            raise RuntimeError("PostgreSQL 18.6 is required")
        with tempfile.TemporaryDirectory() as directory:
            for user, password in credentials.items():
                filename = "admin-password" if user == "postgres" else user
                path = Path(directory) / filename
                path.write_text(password, encoding="utf-8")
                os.chmod(path, 0o600)
            command(["docker", "cp", directory + "/.", name + ":/tmp/sedm-secrets"])
        provision = ["sh", "/opt/medicuria/deploy/production/images/migrator/provision.sh"]
        provision_environment = {
            "PGHOST": "127.0.0.1", "PGUSER": "postgres", "MEDICURIA_SECRET_DIR": "/tmp/sedm-secrets",
            "MEDICURIA_PROVISION_MANIFEST": "\n".join(manifest), "MEDICURIA_HELPER_ROLES": helpers,
        }
        execute(provision, provision_environment)
        if all_services:
            execute(provision, provision_environment)
            # provision.sh creates helper roles NOLOGIN; a deployment that commissions an evidence issuer makes it a login
            # separately, and the issuer R-files (operations R002, privacy R001, referrals R001) require that. Same here, without a password.
            sql(" ".join("ALTER ROLE " + role + " LOGIN NOINHERIT;" for role in helpers.split() if role.endswith("_evidence_issuer")))
        migration_environment = {
            "PGHOST": "127.0.0.1", "PGUSER": "medicuria_analytics_migrator", "PGDATABASE": "medicuria_analytics",
            "MEDICURIA_SERVICE_DIR": "analytics-core", "MEDICURIA_RUNTIME_ROLE": "medicuria_analytics_runtime",
            "MEDICURIA_MIGRATOR_PASSWORD_FILE": "/tmp/sedm-secrets/medicuria_analytics_migrator",
        }
        migrate = ["sh", "/opt/medicuria/deploy/production/images/migrator/migrate.sh"]
        migrator = "medicuria_analytics_migrator"
        sql("""CREATE SCHEMA medicuria_migrator;
               CREATE TABLE medicuria_migrator.applied (
                 file text PRIMARY KEY, sha256 char(64) NOT NULL,
                 applied_at timestamptz NOT NULL DEFAULT clock_timestamp());
               CREATE FUNCTION medicuria_migrator.refuse_receipt() RETURNS trigger
                 LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture_receipt_refused'; END $$;
               CREATE TRIGGER refuse_receipt BEFORE INSERT ON medicuria_migrator.applied
                 FOR EACH ROW EXECUTE FUNCTION medicuria_migrator.refuse_receipt();""", user=migrator)
        refused = execute(migrate, migration_environment, allowed_failure=True)
        if refused.returncode == 0 or "fixture_receipt_refused" not in refused.stderr:
            raise RuntimeError("fixture did not interrupt the first migration receipt")
        if sql("SELECT to_regnamespace('medicuria_analytics') IS NULL;").stdout.strip() != "t":
            raise RuntimeError("failed receipt left committed application DDL")
        # Start both contenders against a completely clean service database.
        sql("DROP SCHEMA medicuria_migrator CASCADE;", user=migrator)

        # Hold the release lock until both live jobs have reached it. This makes
        # stale pre-lock planning observable even when one job starts much faster.
        command(["docker", "exec", "-d", "--env", "PGAPPNAME=sedm_fixture_lock",
                          "--env", "PGPASSWORD=" + credentials["postgres"], name, "psql",
                          "-X", "-h", "127.0.0.1", "-U", "postgres", "-d", "medicuria_analytics",
                          "-c", "SELECT pg_advisory_lock(hashtext('medicuria_migrator')); SELECT pg_sleep(120);"])
        lock_count = """SELECT count(*) FROM pg_locks l JOIN pg_stat_activity a ON a.pid=l.pid
                          WHERE l.locktype='advisory' AND a.datname=current_database()
                            AND l.granted={}"""
        def await_locks(granted, count):
            for _ in range(100):
                if int(sql(lock_count.format(granted)).stdout.strip()) == count:
                    return
                time.sleep(0.1)
            raise RuntimeError("migration contenders failed to reach the test barrier")

        await_locks("true", 1)
        with ThreadPoolExecutor(max_workers=2) as pool:
            jobs = [pool.submit(execute, migrate, migration_environment, allowed_failure=True)
                    for _ in range(2)]
            try:
                await_locks("false", 2)
            finally:
                sql("SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
                    "WHERE datname=current_database() AND application_name='sedm_fixture_lock';")
            for job in jobs:
                if job.result().returncode:
                    raise RuntimeError("concurrent jobs did not both complete")
        count = int(sql("SELECT count(*) FROM medicuria_migrator.applied;").stdout.strip())
        expected = len(list((ROOT / "services/analytics-core/db/migration").glob("V*.sql")))
        expected += len(list((ROOT / "services/analytics-core/db/runtime-authority").glob("R*.sql")))
        if count != expected or count == 0:
            raise RuntimeError("migration ledger does not match source")
        execute(["sh", "/opt/medicuria/deploy/production/images/migrator/migrate.sh"], migration_environment)
        if int(sql("SELECT count(*) FROM medicuria_migrator.applied;").stdout.strip()) != count:
            raise RuntimeError("migration replay changed the ledger")
        def verify_service(service):
            database, runtime = services[service]
            role = "medicuria_" + database + "_migrator"
            database = "medicuria_" + database
            environment = {**migration_environment, "PGUSER": role, "PGDATABASE": database,
                           "MEDICURIA_SERVICE_DIR": service, "MEDICURIA_RUNTIME_ROLE": runtime,
                           "MEDICURIA_MIGRATOR_PASSWORD_FILE": "/tmp/sedm-secrets/" + role}
            source = ROOT / "services" / service / "db"
            files = len(list((source / "migration").glob("V[0-9]*.sql")))
            files += len(list((source / "runtime-authority").glob("R[0-9]*.sql")))
            first = execute(migrate, environment)
            replay = execute(migrate, environment)
            receipts = sql("SELECT count(*) FROM medicuria_migrator.applied;", database=database)
            if not files or first.stdout.count("applying ") != files or int(receipts.stdout.strip()) != files:
                raise RuntimeError("first installation did not apply every file for " + service)
            if "applying " in replay.stdout:
                raise RuntimeError("replay unexpectedly reapplied a file for " + service)
            return service, files

        verified = {"analytics-core": count}
        if all_services:
            with ThreadPoolExecutor(max_workers=3) as pool:
                verified.update(pool.map(verify_service, sorted(services.keys() - verified.keys())))
        if "clinical-core" in services:
            unsafe = sql(f"SELECT count(*) FROM pg_roles WHERE rolname='{dispatcher}' AND (NOT rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolinherit OR rolreplication);").stdout.strip()
            if unsafe != "0" or sql("SELECT count(*) FROM clinical_outbox;", user=dispatcher, database="medicuria_clinical").stdout.strip() != "0":
                raise RuntimeError("bed projection login is missing or not restricted")
            if sql("SELECT count(*) FROM patient_master_index;", user=dispatcher, database="medicuria_clinical", allowed_failure=True).returncode == 0:
                raise RuntimeError("bed projection login can read patients")
        unsafe = sql("SELECT count(*) FROM pg_roles WHERE rolname='medicuria_analytics_runtime' AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolinherit OR rolreplication);").stdout.strip()
        owned = sql("SELECT count(*) FROM pg_class c JOIN pg_roles r ON r.oid=c.relowner WHERE r.rolname='medicuria_analytics_runtime';").stdout.strip()
        tables = sql("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_analytics' AND c.relkind='r';").stdout.strip()
        unforced = sql("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_analytics' AND c.relkind='r' AND NOT (c.relrowsecurity AND c.relforcerowsecurity);").stdout.strip()
        if unsafe != "0" or owned != "0" or unforced != "0" or int(tables) < 13:
            raise RuntimeError("restricted role or FORCE RLS invariant failed")
        insert = "INSERT INTO medicuria_analytics.sources(id,cell_id,facility_id,source_key,name,domain,owner_ref,contract_version,required_fields,max_lateness_minutes,max_staleness_minutes,status,registered_by,version) VALUES (gen_random_uuid(),'%s','%s','%s','Synthetic deployment probe','OPERATIONS','synthetic-deployment-test',1,ARRAY['synthetic'],1,1,'PENDING','%s',1);"
        sql(insert % (CELL_A, FACILITY, "synthetic.a", ACTOR))
        sql(insert % (CELL_B, FACILITY, "synthetic.b", ACTOR))
        scoped = f"BEGIN; SET LOCAL medicuria.cell='{CELL_A}'; SET LOCAL medicuria.facility='{FACILITY}'; "
        if sql("SELECT count(*) FROM medicuria_analytics.sources;", user="medicuria_analytics_runtime").stdout.strip() != "0":
            raise RuntimeError("unscoped runtime query disclosed data")
        if sql(scoped + "SELECT count(*) FROM medicuria_analytics.sources; COMMIT;", user="medicuria_analytics_runtime").stdout.strip() != "1":
            raise RuntimeError("cross-cell runtime read isolation failed")
        denied = sql(scoped + insert % (CELL_B, FACILITY, "synthetic.forbidden", ACTOR) + " COMMIT;", user="medicuria_analytics_runtime", allowed_failure=True)
        if denied.returncode == 0:
            raise RuntimeError("cross-cell runtime write was accepted")
        fixture_service = "sedm-fixture"
        fixture_path = f"/opt/medicuria/services/{fixture_service}/db/migration"
        # A copy of analytics-core plus one later file: the ledger of this database stays complete for the fixture service,
        # so the migrator's ledger guards (missing file, out of order) pass until a case below breaks them on purpose.
        execute(["mkdir", "-p", f"/opt/medicuria/services/{fixture_service}"])
        execute(["cp", "-r", "/opt/medicuria/services/analytics-core/db", f"/opt/medicuria/services/{fixture_service}/db"])
        fixture_env = {**migration_environment, "MEDICURIA_SERVICE_DIR": fixture_service}

        def write_fixture(body, filename="V999__atomicity_fixture.sql"):
            execute(["sh", "-c", 'cat > "$1"', "sh", fixture_path + "/" + filename],
                    input_text=body)

        def assert_refused(body, reason):
            write_fixture(body)
            failed = execute(migrate, fixture_env, allowed_failure=True)
            if failed.returncode == 0 or reason not in failed.stderr:
                raise RuntimeError("migration fixture did not produce the expected refusal: " + failed.stderr[-600:])
            if sql("SELECT to_regclass('sedm_fixture.probe') IS NULL;").stdout.strip() != "t":
                raise RuntimeError("rejected migration committed its table")
            if int(sql("SELECT count(*) FROM medicuria_migrator.applied;").stdout.strip()) != count:
                raise RuntimeError("rejected migration committed a receipt")

        sql("CREATE SCHEMA sedm_fixture AUTHORIZATION medicuria_analytics_migrator; "
            "GRANT CREATE ON SCHEMA sedm_fixture TO medicuria_analytics_runtime; "
            "GRANT medicuria_analytics_runtime TO medicuria_analytics_migrator WITH SET TRUE, INHERIT FALSE;")
        assert_refused("CREATE TABLE sedm_fixture.probe(id int); COMMIT;\n", "transaction")
        assert_refused("CREATE TABLE sedm_fixture.probe(id int);\n\\connect postgres\n", "syntax error")
        assert_refused("CREATE TABLE sedm_fixture.probe(id int); "
                       "ALTER TABLE sedm_fixture.probe OWNER TO medicuria_analytics_runtime;\n",
                       "runtime role is missing or not restricted")
        sql("REVOKE medicuria_analytics_runtime FROM medicuria_analytics_migrator;")
        write_fixture("BEGIN;\nCREATE FUNCTION sedm_fixture.literal() RETURNS text "
                      "LANGUAGE sql AS $$ SELECT $text$\nCOMMIT;\n$text$ $$;\nCOMMIT;\n")
        execute(migrate, fixture_env)
        if sql("SELECT btrim(sedm_fixture.literal(), E'\\r\\n') = 'COMMIT;';").stdout.strip() != "t":
            raise RuntimeError("migration parser changed the quoted SQL function body")
        execute(migrate, fixture_env)

        # Ledger guards. analytics-core itself does not ship the fixture file that this database now records as applied.
        receipts = lambda: int(sql("SELECT count(*) FROM medicuria_migrator.applied;").stdout.strip())
        missing = execute(migrate, migration_environment, allowed_failure=True)
        if missing.returncode == 0 or "applied migration file is missing from this release: migration/V999__atomicity_fixture.sql" not in missing.stderr:
            raise RuntimeError("a deleted applied migration was not refused: " + missing.stderr[-600:])
        write_fixture("CREATE FUNCTION sedm_fixture.duplicate() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$;\n", "V999__duplicate_fixture.sql")
        duplicate = execute(migrate, fixture_env, allowed_failure=True)
        execute(["rm", fixture_path + "/V999__duplicate_fixture.sql"])
        if duplicate.returncode == 0 or "REFUSED: duplicate migration version" not in duplicate.stderr:
            raise RuntimeError("a duplicate migration version was not refused: " + duplicate.stderr[-600:])
        late_file = "migration/V000__late_fixture.sql"
        write_fixture("CREATE FUNCTION sedm_fixture.late() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$;\n", "V000__late_fixture.sql")
        late = execute(migrate, fixture_env, allowed_failure=True)
        if late.returncode == 0 or "out-of-order migration, a higher version is already applied: " + late_file not in late.stderr:
            raise RuntimeError("an out-of-order migration was not refused: " + late.stderr[-600:])
        if sql("SELECT to_regprocedure('sedm_fixture.late()') IS NULL AND to_regprocedure('sedm_fixture.duplicate()') IS NULL;").stdout.strip() != "t" or receipts() != count + 1:
            raise RuntimeError("a refused ledger guard case changed the database")
        other = execute(migrate, {**fixture_env, "MEDICURIA_MIGRATOR_ALLOW_OUT_OF_ORDER": "migration/V000__another.sql"}, allowed_failure=True)
        if other.returncode == 0 or receipts() != count + 1:
            raise RuntimeError("an override naming another file permitted the out-of-order migration")
        overridden = execute(migrate, {**fixture_env, "MEDICURIA_MIGRATOR_ALLOW_OUT_OF_ORDER": late_file})
        if "OVERRIDE used" not in overridden.stderr or late_file not in overridden.stderr or receipts() != count + 2:
            raise RuntimeError("the named out-of-order override was not applied and logged")
        if sql("SELECT to_regprocedure('sedm_fixture.late()') IS NOT NULL;").stdout.strip() != "t":
            raise RuntimeError("the overridden migration did not run")
        execute(migrate, fixture_env)

        sql("UPDATE medicuria_migrator.applied SET sha256=repeat('0',64) WHERE file=(SELECT max(file) FROM medicuria_migrator.applied);")
        tampered = execute(["sh", "/opt/medicuria/deploy/production/images/migrator/migrate.sh"], fixture_env, allowed_failure=True)
        if tampered.returncode == 0 or "checksum differs" not in tampered.stderr:
            raise RuntimeError("tampered migration ledger was not refused")
        return {"status": "PASSED", "postgresVersion": version, "migrationFiles": count, "serviceLedgerFiles": verified, "forcedRlsTables": int(tables), "restrictedRuntimeRole": True, "runtimeOwnsRelations": False, "migrationReplayIdempotent": True, "concurrentJobsSerialized": True, "receiptFailureRolledBackDdl": True, "crossCellReadDenied": True, "crossCellWriteDenied": True, "tamperedLedgerRefused": True, "deletedAppliedFileRefused": True, "duplicateVersionRefused": True, "outOfOrderRefused": True, "outOfOrderOverrideNamedAndLogged": True, "transactionControlRefused": True, "clientCommandRefused": True, "unsafeOwnershipRolledBack": True, "quotedFunctionBodyPreserved": True, "network": "none", "publishedPorts": False, "productionQualification": False}
    finally:
        command(["docker", "rm", "--force", "--volumes", name], allowed_failure=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--execute-disposable", action="store_true", required=True)
    parser.add_argument("--all-services", action="store_true", help="Verify every database in the chart registry")
    args = parser.parse_args()
    try:
        print(json.dumps(probe(args.all_services), indent=2))
    except (RuntimeError, OSError, subprocess.SubprocessError) as error:
        print(json.dumps({"status": "FAILED", "reason": str(error)}))
        raise SystemExit(1)
