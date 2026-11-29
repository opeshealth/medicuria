#!/usr/bin/env python3
"""Exercise the existing production migrator on disposable PostgreSQL 18.6.

No published ports, no internet network, no existing database or volume mounts.
All rows are synthetic. This validates migrator/role/RLS behavior, not deployment
qualification, identity acceptance, high availability or clinical authorization.
"""

import argparse
import json
import os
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
        raise RuntimeError("disposable integration command failed: " + result.stderr[-1500:])
    return result


def probe() -> dict:
    name = "synqoria-sedm-migrator-" + secrets.token_hex(6)
    credentials = {"postgres": secrets.token_hex(24), "synqoria_analytics_migrator": secrets.token_hex(24), "synqoria_analytics_runtime": secrets.token_hex(24)}

    def execute(arguments, environment=None, **options):
        flags = []
        for key, value in (environment or {}).items():
            flags += ["--env", key + "=" + value]
        return command(["docker", "exec", *flags, name, *arguments], **options)

    def sql(query, user="postgres", database="synqoria_analytics", allowed_failure=False):
        return execute(["psql", "-X", "-A", "-t", "-q", "-v", "ON_ERROR_STOP=1", "-h", "127.0.0.1", "-U", user, "-d", database, "-c", query], {"PGPASSWORD": credentials[user]}, allowed_failure=allowed_failure)

    try:
        command(["docker", "run", "--detach", "--name", name, "--network", "none", "--env", "POSTGRES_PASSWORD=" + credentials["postgres"], "--mount", f"type=bind,source={ROOT},target=/opt/synqoria,readonly", IMAGE])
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
        execute(["sh", "/opt/synqoria/deploy/production/images/migrator/provision.sh"], {
            "PGHOST": "127.0.0.1", "PGUSER": "postgres", "SYNQORIA_SECRET_DIR": "/tmp/sedm-secrets",
            "SYNQORIA_PROVISION_MANIFEST": "synqoria_analytics|synqoria_analytics_migrator|synqoria_analytics_runtime",
        })
        migration_environment = {
            "PGHOST": "127.0.0.1", "PGUSER": "synqoria_analytics_migrator", "PGDATABASE": "synqoria_analytics",
            "SYNQORIA_SERVICE_DIR": "analytics-core", "SYNQORIA_RUNTIME_ROLE": "synqoria_analytics_runtime",
            "SYNQORIA_MIGRATOR_PASSWORD_FILE": "/tmp/sedm-secrets/synqoria_analytics_migrator",
        }
        execute(["sh", "/opt/synqoria/deploy/production/images/migrator/migrate.sh"], migration_environment)
        count = int(sql("SELECT count(*) FROM synqoria_migrator.applied;").stdout.strip())
        expected = len(list((ROOT / "services/analytics-core/db/migration").glob("V*.sql")))
        expected += len(list((ROOT / "services/analytics-core/db/runtime-authority").glob("R*.sql")))
        if count != expected or count == 0:
            raise RuntimeError("migration ledger does not match source")
        execute(["sh", "/opt/synqoria/deploy/production/images/migrator/migrate.sh"], migration_environment)
        if int(sql("SELECT count(*) FROM synqoria_migrator.applied;").stdout.strip()) != count:
            raise RuntimeError("migration replay changed the ledger")
        unsafe = sql("SELECT count(*) FROM pg_roles WHERE rolname='synqoria_analytics_runtime' AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolinherit OR rolreplication);").stdout.strip()
        owned = sql("SELECT count(*) FROM pg_class c JOIN pg_roles r ON r.oid=c.relowner WHERE r.rolname='synqoria_analytics_runtime';").stdout.strip()
        tables = sql("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='synqoria_analytics' AND c.relkind='r';").stdout.strip()
        unforced = sql("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='synqoria_analytics' AND c.relkind='r' AND NOT (c.relrowsecurity AND c.relforcerowsecurity);").stdout.strip()
        if unsafe != "0" or owned != "0" or unforced != "0" or int(tables) < 13:
            raise RuntimeError("restricted role or FORCE RLS invariant failed")
        insert = "INSERT INTO synqoria_analytics.sources(id,cell_id,facility_id,source_key,name,domain,owner_ref,contract_version,required_fields,max_lateness_minutes,max_staleness_minutes,status,registered_by,version) VALUES (gen_random_uuid(),'%s','%s','%s','Synthetic deployment probe','OPERATIONS','synthetic-deployment-test',1,ARRAY['synthetic'],1,1,'PENDING','%s',1);"
        sql(insert % (CELL_A, FACILITY, "synthetic.a", ACTOR))
        sql(insert % (CELL_B, FACILITY, "synthetic.b", ACTOR))
        scoped = f"BEGIN; SET LOCAL synqoria.cell='{CELL_A}'; SET LOCAL synqoria.facility='{FACILITY}'; "
        if sql("SELECT count(*) FROM synqoria_analytics.sources;", user="synqoria_analytics_runtime").stdout.strip() != "0":
            raise RuntimeError("unscoped runtime query disclosed data")
        if sql(scoped + "SELECT count(*) FROM synqoria_analytics.sources; COMMIT;", user="synqoria_analytics_runtime").stdout.strip() != "1":
            raise RuntimeError("cross-cell runtime read isolation failed")
        denied = sql(scoped + insert % (CELL_B, FACILITY, "synthetic.forbidden", ACTOR) + " COMMIT;", user="synqoria_analytics_runtime", allowed_failure=True)
        if denied.returncode == 0:
            raise RuntimeError("cross-cell runtime write was accepted")
        sql("UPDATE synqoria_migrator.applied SET sha256=repeat('0',64) WHERE file=(SELECT min(file) FROM synqoria_migrator.applied);")
        tampered = execute(["sh", "/opt/synqoria/deploy/production/images/migrator/migrate.sh"], migration_environment, allowed_failure=True)
        if tampered.returncode == 0 or "checksum differs" not in tampered.stderr:
            raise RuntimeError("tampered migration ledger was not refused")
        return {"status": "PASSED", "postgresVersion": version, "migrationFiles": count, "forcedRlsTables": int(tables), "restrictedRuntimeRole": True, "runtimeOwnsRelations": False, "migrationReplayIdempotent": True, "crossCellReadDenied": True, "crossCellWriteDenied": True, "tamperedLedgerRefused": True, "network": "none", "publishedPorts": False, "productionQualification": False}
    finally:
        command(["docker", "rm", "--force", "--volumes", name], allowed_failure=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--execute-disposable", action="store_true", required=True)
    parser.parse_args()
    try:
        print(json.dumps(probe(), indent=2))
    except (RuntimeError, OSError, subprocess.SubprocessError) as error:
        print(json.dumps({"status": "FAILED", "reason": str(error)}))
        raise SystemExit(1)
