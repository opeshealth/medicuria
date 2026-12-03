"""Private PostgreSQL 18.6 TLS regression for the deployed identity commissioning probe.

Put initdb, pg_ctl, psql, openssl and node on PATH. Never uses an existing cluster.
"""
import contextlib
import json
import os
import re
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[3]
SCHEMA = ROOT / "services/identity/db"
PROBE = ROOT / "deploy/production/preflight/identity-db.mjs"
CELL = "bbe104f2-2db4-499c-bc96-d31b6fc4844f"
LOGINS = {
    "replay": "medicuria_oidc_replay_login",
    "session": "medicuria_staff_session_login",
    "audit": "medicuria_identity_audit_login",
    "roster": "private_test_roster_login",
}
SCRIPTS = (
    "oidc_replay_state_candidate.sql", "oidc_replay_roles_rls_v1.sql", "staff_sessions_v1.sql",
    "staff_session_janitor_v1.sql", "staff_security_audit_v1.sql", "identity_runtime_login_principals_v1.sql",
)


class IdentityDatabaseCommissioning(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        for name in ("initdb", "pg_ctl", "psql", "openssl", "node"):
            if not shutil.which(name):
                raise RuntimeError("Required private test executable missing: " + name)
        version = subprocess.check_output(["initdb", "--version"], text=True).strip()
        if not re.fullmatch(r"initdb \(PostgreSQL\) 18\.6(?: \([^)]+\))?", version):
            raise RuntimeError("Private server binaries must be PostgreSQL 18.6")
        private = tempfile.TemporaryDirectory(prefix="identity-preflight-")
        cls.addClassCleanup(private.cleanup)
        cls.work = Path(private.name)
        data = cls.work / "cluster"
        cls.primary = data
        env = {k: v for k, v in os.environ.items() if not k.upper().startswith("PG")}
        cls.env = {**env, "PGSERVICEFILE": str(cls.work / "services.conf"),
                   "PGPASSFILE": str(cls.work / "passfile")}
        admin_pass = secrets.token_hex(32)
        pwfile = cls.work / "init.pass"
        pwfile.write_text(admin_pass + "\n")
        pwfile.chmod(0o600)
        cls.run_tool(["initdb", "-D", str(data), "--username=fixture_dba", "-A", "scram-sha-256",
                      "--pwfile=" + str(pwfile), "--encoding=UTF8", "--locale=C"])
        pwfile.unlink()
        cls.run_tool(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-sha256",
                      "-keyout", str(data / "server.key"), "-out", str(data / "server.crt"),
                      "-days", "1", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost"])
        (data / "server.key").chmod(0o600)
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            port = listener.getsockname()[1]
        cls.primary_port = port
        with (data / "postgresql.conf").open("a") as cfg:
            cfg.write(f"\nlisten_addresses='127.0.0.1'\nport={port}\nssl=on\nunix_socket_directories=''\n")
        cls.run_tool(["pg_ctl", "-D", str(data), "-l", str(cls.work / "postgres.log"), "-w", "start"])
        cls.addClassCleanup(cls.run_tool, ["pg_ctl", "-D", str(data), "-m", "fast", "-w", "stop"])
        cls.private_aliases = ["site_" + secrets.token_hex(4) for _ in LOGINS]
        cls.service_file = cls.work / "services.conf"
        cert = (data / "server.crt").as_posix()
        common = f"host=localhost\nhostaddr=127.0.0.1\nport={port}\nsslmode=verify-full\nsslrootcert={cert}\n"
        logins = {"fixture_admin": "fixture_dba", **dict(zip(cls.private_aliases, LOGINS.values(), strict=True))}
        cls.baseline = "".join(f"[{alias}]\n{common}dbname=postgres\nuser={user}\n" for alias, user in logins.items())
        cls.service_file.write_text(cls.baseline)
        cls.secrets = {user: secrets.token_hex(32) for user in LOGINS.values()}
        passwords = {"fixture_dba": admin_pass, **cls.secrets}
        passfile = cls.work / "passfile"
        passfile.write_text("".join(f"{host}:{port}:*:{u}:{pw}\n" for host in ("localhost", "wrong.test")
                                    for u, pw in passwords.items()))
        passfile.chmod(0o600)
        for name in SCRIPTS:
            cls.sql((SCHEMA / name).read_text(encoding="utf-8"))
        cls.sql("""
            CREATE ROLE medicuria_identity_m33_screens_runtime NOLOGIN NOINHERIT;
            CREATE ROLE fixture_m33_owner NOLOGIN NOINHERIT;
            ALTER SCHEMA medicuria_identity OWNER TO fixture_m33_owner;
            CREATE ROLE medicuria_identity_admin_runtime NOLOGIN NOINHERIT;
            CREATE ROLE medicuria_identity_grant_feed_reader NOLOGIN NOINHERIT;
            CREATE ROLE private_test_roster_login LOGIN NOINHERIT;
            GRANT medicuria_identity_grant_feed_reader TO private_test_roster_login
                WITH ADMIN FALSE, INHERIT FALSE, SET TRUE;
        """)
        for name in ("workforce_grant_admin_v1.sql", "workforce_grant_feed_reader_v1.sql", "m33_screens_v1.sql", "m33_p03_session_registry_v1.sql"):
            cls.sql("SET ROLE fixture_m33_owner;\n" + (SCHEMA / name).read_text(encoding="utf-8"))
        for user, password in cls.secrets.items():
            cls.sql(f"ALTER ROLE {user} PASSWORD '{password}'")
        cls.sql("CREATE DATABASE private_other_database TEMPLATE postgres")

    @classmethod
    def run_tool(cls, args, text=None):
        result = subprocess.run(args, input=text, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                text=True, encoding="utf-8",
                                errors="replace", timeout=90, env=cls.env, cwd=cls.work)
        if result.returncode:
            raise RuntimeError("Private fixture command failed: " + Path(args[0]).name)

    @classmethod
    def sql(cls, text):
        return cls.run_tool(["psql", "-XqAtw", "-v", "ON_ERROR_STOP=1", "-d", "service=fixture_admin"], text)

    @contextlib.contextmanager
    def change(self, sql, undo):
        self.sql(sql)
        try:
            yield
        finally:
            self.sql(undo)

    def probe(self, succeed=False, args=None):
        result = subprocess.run(["node", str(PROBE), *(args or self.private_aliases + [CELL])], cwd=self.work,
                                env=self.env, capture_output=True, encoding="utf-8", timeout=65)
        self.assertEqual(result.stderr, "")
        self.assertEqual(result.returncode, 0 if succeed else 1, result.stdout)
        evidence = json.loads(result.stdout)
        self.assertEqual(evidence["ok"], succeed)
        for secret in [CELL, *self.private_aliases, *self.secrets.values(), *LOGINS.values(),
                       str(self.work), "localhost", "127.0.0.1", "private_other_database"]:
            self.assertNotIn(secret, result.stdout)
        return evidence["checks"]

    def test_deployed_grants_and_force_rls(self):
        self.assertEqual(self.probe(True), {key: ["passed"] for key in (*LOGINS, "same_database", "web_roles")})

    def test_missing_session_delete(self):
        table = "medicuria_identity.staff_sessions"
        role = "medicuria_staff_session_runtime"
        with self.change(f"REVOKE DELETE ON {table} FROM {role}", f"GRANT DELETE ON {table} TO {role}"):
            self.assertEqual(self.probe()["session"], ["relation_grants"])

    def test_missing_session_registry_authority(self):
        op = "medicuria_identity.m33_active_p03(text,uuid,uuid)"
        role = "medicuria_staff_session_runtime"
        with self.change(f"REVOKE EXECUTE ON FUNCTION {op} FROM {role}", f"GRANT EXECUTE ON FUNCTION {op} TO {role}"):
            self.assertEqual(self.probe()["session"], ["session_registry_functions"])

    def test_missing_feed_select(self):
        table = "medicuria_identity.workforce_grants_feed"
        role = "medicuria_identity_grant_feed_reader"
        with self.change(f"REVOKE SELECT ON {table} FROM {role}", f"GRANT SELECT ON {table} TO {role}"):
            self.assertEqual(self.probe()["roster"], ["connection_role_or_query_unavailable"])

    def test_uncommissioned_audit_membership(self):
        role, login = "medicuria_identity_audit_writer", LOGINS["audit"]
        with self.change(f"REVOKE {role} FROM {login}",
                         f"GRANT {role} TO {login} WITH ADMIN FALSE, INHERIT FALSE, SET TRUE"):
            self.assertEqual(self.probe()["audit"], ["connection_role_or_query_unavailable"])

    def test_wrong_force_row_security(self):
        table = "medicuria_identity.workforce_grants"
        with self.change(f"ALTER TABLE {table} NO FORCE ROW LEVEL SECURITY",
                         f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY"):
            self.assertEqual(self.probe()["roster"], ["feed_policy"])

    def test_web_policy_drift(self):
        table = "medicuria_identity.staff_sessions"
        with self.change(f"ALTER TABLE {table} NO FORCE ROW LEVEL SECURITY",
                         f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY"):
            results = self.probe()
            for lane in ("replay", "session", "audit"):
                self.assertEqual(results[lane], ["web_policies"])

    def test_extra_column_grant_on_login(self):
        table = "medicuria_identity.staff_sessions"
        login = LOGINS["audit"]
        with self.change(f"GRANT SELECT (sealed_record) ON {table} TO {login}",
                         f"REVOKE SELECT (sealed_record) ON {table} FROM {login}"):
            self.assertEqual(self.probe()["audit"], ["relation_grants"])

    def test_tls_hostname_mismatch(self):
        try:
            self.service_file.write_text(self.baseline.replace("host=localhost", "host=wrong.test"))
            results = self.probe()
            for lane in LOGINS:
                self.assertEqual(results[lane], ["connection_role_or_query_unavailable"])
        finally:
            self.service_file.write_text(self.baseline)

    def test_other_database_with_identical_grants(self):
        try:
            a, b = self.baseline.split("[" + self.private_aliases[3] + "]")
            self.service_file.write_text(a + "[" + self.private_aliases[3] + "]" +
                                         b.replace("dbname=postgres", "dbname=private_other_database"))
            results = self.probe()
            self.assertEqual(results["roster"], ["passed"])
            self.assertEqual(results["same_database"], ["unverified_or_different"])
        finally:
            self.service_file.write_text(self.baseline)

    def test_four_aliases_on_one_physical_standby(self):
        # A cold filesystem copy of this disposable server is a real physical replica.
        # Restart the primary before the standby so physical replication can stream normally.
        replica = self.work / "replica"
        self.run_tool(["pg_ctl", "-D", str(self.primary), "-m", "fast", "-w", "stop"])
        try:
            shutil.copytree(self.primary, replica)
        finally:
            self.run_tool(["pg_ctl", "-D", str(self.primary), "-l", str(self.work / "postgres.log"), "-w", "start"])
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            replica_port = listener.getsockname()[1]
        (replica / "standby.signal").touch()
        with (replica / "postgresql.conf").open("a") as cfg:
            cfg.write(f"\nport={replica_port}\nprimary_conninfo='service=fixture_admin'\n")
        self.run_tool(["pg_ctl", "-D", str(replica), "-l", str(self.work / "replica.log"), "-w", "start"])
        self.addCleanup(self.run_tool, ["pg_ctl", "-D", str(replica), "-m", "fast", "-w", "stop"])
        first, runtimes = self.baseline.split("[" + self.private_aliases[0] + "]")
        passfile = self.work / "passfile"
        passwords = passfile.read_text()
        try:
            self.service_file.write_text(first + "[" + self.private_aliases[0] + "]" +
                                         runtimes.replace(f"port={self.primary_port}\n", f"port={replica_port}\n"))
            passfile.write_text(passwords + passwords.replace(f":{self.primary_port}:", f":{replica_port}:"))
            results = self.probe()
            self.assertEqual(results["same_database"], ["passed"])
            for lane in LOGINS:
                self.assertEqual(results[lane], ["primary_required"])
        finally:
            self.service_file.write_text(self.baseline)
            passfile.write_text(passwords)

    def test_invalid_aliases_are_redacted(self):
        results = self.probe(args=self.private_aliases[:3] + [self.private_aliases[0], CELL])
        self.assertEqual(results, {"configuration": "invalid_arguments"})


if __name__ == "__main__":
    unittest.main(verbosity=2)
