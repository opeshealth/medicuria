"""Local M11 panel catalogue verification on a disposable PostgreSQL 18.6 cluster. Run from the matching PR checkout with Java 25, Maven and PostgreSQL on PATH."""
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile

ROOT = Path.cwd()
CLINICAL = ROOT / "services/clinical-core"
NUTRITION = ROOT / "services/nutrition-core"
PROBE = ROOT / "tests/integration/M07M26Withdrawal.java"


def check(command, *, env, content=None):
    # pg_ctl may leave inherited output handles open on Windows. The server uses a private logfile.
    subprocess.run(command, input=content, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                   text=True, encoding="utf-8", env=env, check=True, timeout=120)


def execute(tmp):
    env = {k: v for k, v in os.environ.items() if not k.startswith(("PG", "SYNQORIA_"))}
    version = subprocess.check_output(["postgres", "--version"], text=True, env=env).split()
    if len(version) < 3 or version[2] != "18.6":
        raise ValueError("PostgreSQL 18.6 binaries required")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    admin_pass, clinical_pass, nutrition_pass = (secrets.token_hex(24) for _ in range(3))
    pwfile = tmp / "init.pass"
    pwfile.write_text(admin_pass + "\n", encoding="ascii")
    pwfile.chmod(0o600)
    cluster = tmp / "cluster"
    check(["initdb", "-D", str(cluster), "-U", "fixture_admin", "-A", "scram-sha-256",
           "--pwfile", str(pwfile), "--locale=C", "--encoding=UTF8"], env=env)
    pwfile.unlink()
    with (cluster / "postgresql.conf").open("a") as handle:
        handle.write(f"\nlisten_addresses='127.0.0.1'\nport={port}\nunix_socket_directories=''\n")
    check(["pg_ctl", "-D", str(cluster), "-l", str(tmp / "postgres.log"), "-w", "start"], env=env)
    try:
        pg = {**env, "PGHOST": "127.0.0.1", "PGPORT": str(port), "PGUSER": "fixture_admin",
              "PGPASSWORD": admin_pass, "PGCONNECT_TIMEOUT": "5"}
        def sql(database, statements):
            check(["psql", "-X", "-w", "-q", "-v", "ON_ERROR_STOP=1", "-d", database],
                  env=pg, content=statements)
        sql("postgres", "CREATE DATABASE m07_test;\nCREATE DATABASE m26_test;")
        for role in ("synqoria_clinical_runtime", "synqoria_outbox_dispatcher", "synqoria_lookup_indexer"):
            sql("m07_test", f"CREATE ROLE {role} LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB "
                            f"NOREPLICATION NOBYPASSRLS PASSWORD '{clinical_pass}'")
        migrations = sorted((CLINICAL / "db/migration").glob("V0*.sql"))
        overlays = sorted((CLINICAL / "db/runtime-authority").glob("R0*.sql"))
        # psql must process the repository migrations with their normal file boundaries.
        for path in [*migrations, *sorted((CLINICAL/"db/migration").glob("V143*.sql")), *overlays, *sorted((CLINICAL/"db/runtime-authority").glob("R143*.sql"))]:
            try:
                sql("m07_test", path.read_text(encoding="utf-8-sig"))
            except subprocess.CalledProcessError as error:
                raise RuntimeError("Could not apply " + path.name) from error
        endpoint = f"jdbc:postgresql://127.0.0.1:{port}"
        runtime = {**env, "SYNQORIA_CC_PG_TEST": "1", "SYNQORIA_NUTRITION_PG_TEST": "1",
                   "SYNQORIA_CC_TEST_JDBC_URL": endpoint + "/m07_test",
                   "SYNQORIA_CC_TEST_DB_USER": "synqoria_clinical_runtime",
                   "SYNQORIA_CC_TEST_DB_PASSWORD": clinical_pass,
                   "SYNQORIA_CC_TEST_ADMIN_JDBC_URL": endpoint + "/m07_test",
                   "SYNQORIA_CC_TEST_ADMIN_USER": "fixture_admin", "SYNQORIA_CC_TEST_ADMIN_PASSWORD": admin_pass,
                   "SYNQORIA_NUTRITION_TEST_JDBC_URL": endpoint + "/m26_test",
                   "SYNQORIA_NUTRITION_TEST_ADMIN_USER": "fixture_admin",
                   "SYNQORIA_NUTRITION_TEST_ADMIN_PASSWORD": admin_pass,
                   "SYNQORIA_NUTRITION_TEST_DB_PASSWORD": nutrition_pass}
        print("Fresh PostgreSQL 18.6 applied", len(migrations) + len(overlays), "versioned scripts.", flush=True)
        mvn = shutil.which("mvn")
        return subprocess.run([mvn, "-o", "-B", "-ntp", "test", "-Dtest=Lab*"], env=runtime, cwd=CLINICAL, timeout=480).returncode
    finally:
        check(["pg_ctl", "-D", str(cluster), "-m", "fast", "-w", "stop"], env=env)


if __name__ == "__main__":
    for tool in ("java", "javac", "postgres", "initdb", "psql", "pg_ctl"):
        if not shutil.which(tool):
            sys.exit("Missing required executable: " + tool)
    with tempfile.TemporaryDirectory(prefix="m11-lab-queues-") as directory:
        sys.exit(execute(Path(directory)))
