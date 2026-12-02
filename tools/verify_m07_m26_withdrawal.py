"""Run the M07/M26 withdrawal acceptance probe in a new private PostgreSQL 18.6 cluster.

Requires Java 25, PostgreSQL 18.6 binaries on PATH and the two Maven test-compile/classpath
outputs documented in the handoff. Exit 0 for observed safe behavior, 2 for the reproduced
known gap, and 1 for any setup or other assertion failure.
"""
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
CLINICAL = ROOT / "services/clinical-core"
NUTRITION = ROOT / "services/nutrition-core"
PROBE = ROOT / "tests/integration/M07M26Withdrawal.java"


def check(command, *, env, content=None):
    # pg_ctl may leave inherited output handles open on Windows. The server uses a private logfile.
    subprocess.run(command, input=content, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                   text=True, encoding="utf-8", env=env, check=True, timeout=120)


def make_tls_fixture(tmp, env):
    check(["keytool", "-genkeypair", "-keystore", str(tmp / "relay.p12"), "-storetype", "PKCS12",
               "-storepass:env", "SYNQORIA_FIXTURE_KEY_PASSWORD", "-alias", "relay", "-keyalg", "RSA",
               "-keysize", "2048", "-validity", "1", "-dname", "CN=localhost",
               "-ext", "SAN=DNS:localhost,IP:127.0.0.1"], env=env)
    check(["keytool", "-exportcert", "-keystore", str(tmp / "relay.p12"), "-storepass:env", "SYNQORIA_FIXTURE_KEY_PASSWORD",
           "-alias", "relay", "-file", str(tmp / "relay.cer")], env=env)
    check(["keytool", "-importcert", "-noprompt", "-keystore", str(tmp / "trust.p12"), "-storetype", "PKCS12",
           "-storepass:env", "SYNQORIA_FIXTURE_KEY_PASSWORD", "-alias", "relay", "-file", str(tmp / "relay.cer")], env=env)


def execute(tmp, module_suites=False):
    env = {k: v for k, v in os.environ.items() if not k.startswith(("PG", "SYNQORIA_"))}
    version = subprocess.check_output(["postgres", "--version"], text=True, env=env).split()
    if len(version) < 3 or version[2] != "18.6":
        raise ValueError("PostgreSQL 18.6 binaries required")
    classpath = [str(tmp)]
    for module in (CLINICAL, NUTRITION):
        outputs = module / "target"
        classpath.extend([str(outputs / "classes"), str(outputs / "test-classes")])
        classpath.extend((outputs / "allergy-withdrawal.classpath").read_text().strip().split(os.pathsep))
    classpath = os.pathsep.join(dict.fromkeys(classpath))
    # Java argument files avoid Windows command-line limits. Convert paths to portable JVM slashes.
    cp_args = tmp / "classpath.args"
    cp_args.write_text('-classpath\n"' + classpath.replace("\\", "/") + '"\n', encoding="utf-8")
    check(["javac", "--release", "25", "@" + str(cp_args), "-d", str(tmp), str(PROBE), str(PROBE.with_name("M07M26Delivery.java"))], env=env)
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
        for path in [*migrations, *(CLINICAL / "db/migration").glob("V141*.sql"), *(CLINICAL / "db/migration").glob("V142*.sql"),
                     *overlays, *(CLINICAL / "db/runtime-authority").glob("R14[12]*.sql")]:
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
        for phase in ("prepare", "resume"):
            result = subprocess.run(["java", "@" + str(cp_args), "org.synqoria.nutrition.M07M26Withdrawal", phase, str(tmp / "test-state.json")],
                                    cwd=NUTRITION, env=runtime, text=True, encoding="utf-8", errors="replace",
                                    stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=120)
            evidence = [line for line in result.stdout.splitlines() if line.startswith(("PASS:", "GAP:"))]
            if result.returncode in (0, 2) and len(evidence) == 1:
                if evidence[0].startswith("PASS:" if result.returncode == 0 else "GAP:"):
                    print(evidence[0])
                    if result.returncode == 2:
                        return 2
                    continue
            for line in result.stdout.splitlines():
                if line.startswith(("Exception in thread", "Caused by:", "\tat org.synqoria.")):
                    print(line.replace(admin_pass, "[redacted]").replace(clinical_pass, "[redacted]")
                          .replace(nutrition_pass, "[redacted]"), file=sys.stderr)
            raise RuntimeError("Cross-module assertions or fixture failed; no acceptance result")
        fixture_key = secrets.token_hex(24)
        cert_env = {**runtime, "SYNQORIA_FIXTURE_KEY_PASSWORD": fixture_key}
        make_tls_fixture(tmp, cert_env)
        subprocess.run(["java", "@" + str(cp_args), "org.synqoria.nutrition.M07M26Delivery", str(tmp / "test-state.json")],
                       cwd=NUTRITION, env=cert_env, check=True, timeout=180)
        if module_suites:
            maven = shutil.which("mvn")
            for module, arguments in [
                (CLINICAL, ["-Dtest=PatientSafetyStatePgIntegrationTest,AllergyPgIntegrationTest,AllergyHttpPgIntegrationTest,AllergyContractTest"]),
                (NUTRITION, []),
            ]:
                subprocess.run([maven, "-B", "-ntp", "test", *arguments],
                               cwd=module, env=runtime, check=True, timeout=900)
        return 0
    finally:
        check(["pg_ctl", "-D", str(cluster), "-m", "fast", "-w", "stop"], env=env)


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--module-suites", action="store_true", help="also run the full M07 and M26 CI test selections")
    parser.add_argument("--prepare-relay-tls", type=Path, help="generate temporary loopback certificates only")
    args = parser.parse_args()
    if args.prepare_relay_tls:
        make_tls_fixture(args.prepare_relay_tls, os.environ)
        sys.exit(0)
    for tool in ("java", "javac", "postgres", "initdb", "psql", "pg_ctl"):
        if not shutil.which(tool):
            sys.exit("Missing required executable: " + tool)
    with tempfile.TemporaryDirectory(prefix="m07-m26-withdrawal-") as directory:
        sys.exit(execute(Path(directory), args.module_suites))
