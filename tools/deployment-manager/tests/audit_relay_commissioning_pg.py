"""Verify the SEDM commissioning command against an isolated real M34 relay and PostgreSQL 18.6.

Requires built medicuriactl and audit-relay jars, Java 25, local PostgreSQL 18.6 binaries,
psycopg 3 and cryptography. Uses a new temporary cluster on loopback and no hospital configuration.
"""
import argparse
import json
import os
import secrets
import socket
import subprocess
import tempfile
from pathlib import Path
from uuid import uuid4

import psycopg
from psycopg import sql
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

ROOT = Path(__file__).resolve().parents[3]


def run(command, *, stdin=None, env=None, expected=0):
    # The Windows server can inherit pg_ctl's output handles. Do not pipe those into the parent test.
    output = subprocess.DEVNULL if Path(str(command[0])).stem == "pg_ctl" else subprocess.PIPE
    result = subprocess.run(command, input=stdin, text=True, stdout=output, stderr=output, env=env,
                            timeout=90, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if result.returncode != expected:
        # Process output or arguments can contain private connection/file details.
        raise RuntimeError(f"{Path(str(command[0])).name} exited {result.returncode}, expected {expected}")
    return result


def write_json(path, value):
    path.write_text(json.dumps(value), encoding="utf-8")


def exercise(args, work, port, admin):
    database = dict(host="127.0.0.1", port=port, user="postgres", password=admin, dbname="postgres")
    jdbc = f"jdbc:postgresql://127.0.0.1:{port}/postgres"
    roles = {r: secrets.token_hex(24) for r in ("medicuria_privacy_runtime", "medicuria_audit_relay_runtime", "medicuria_audit_relay_reader")}
    with psycopg.connect(**database, autocommit=True) as connection:
        if connection.execute("SHOW server_version_num").fetchone()[0] != "180006":
            raise RuntimeError("this test requires PostgreSQL 18.6")
        for name, password in roles.items():
            connection.execute(sql.SQL("CREATE ROLE {} LOGIN NOINHERIT PASSWORD {}").format(sql.Identifier(name), sql.Literal(password)))
        for service in ("privacy-core", "audit-relay"):
            for migration in sorted((ROOT / "services" / service / "db/migration").glob("V*.sql"), key=lambda f: int(f.name[1:].split("__")[0])):
                connection.execute(migration.read_text(encoding="utf-8-sig"), prepare=False)

    def secret(name, value):
        path = work / name
        path.write_bytes(value)
        return str(path)

    relay_role = "medicuria_audit_relay_runtime"
    source_role = "medicuria_audit_relay_reader"
    cell = str(uuid4())
    scopes = [{"cell": cell, "facility": str(uuid4())} for _ in range(2)]
    source = {"key": "m32.privacy", "jdbcUrl": jdbc, "username": source_role, "passwordFile": secret("reader", roles[source_role].encode())}
    config = {"scopes": scopes, "sources": [source], "relayDatabase": {
        "jdbcUrl": jdbc, "username": relay_role, "passwordFile": secret("state", roles[relay_role].encode())},
        "token": {"endpoint": "https://unused.invalid/token", "clientId": "isolated", "audience": "isolated",
                  "clientSecretFile": secret("client", secrets.token_bytes(16).hex().encode())},
        "auditBaseUrl": "https://unused.invalid", "signing": {"keyId": "disposable",
        "privateKeyFile": secret("signer", Ed25519PrivateKey.generate().private_bytes(
            serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))}}
    registry = json.loads((ROOT / "services/audit-relay/config/sources.json").read_text(encoding="utf-8"))
    registry["sources"] = [row for row in registry["sources"] if row["key"] == source["key"]]
    if len(registry["sources"]) != 1:
        raise RuntimeError("expected the real M32 source mapping")
    registry_path, active, approved = (work / name for name in ("registry.json", "active.json", "approved.json"))
    write_json(approved, {"scopes": scopes, "sources": [{"key": source["key"]}]})
    write_json(registry_path, registry)
    write_json(active, config)
    env = {**os.environ, "MEDICURIA_AUDIT_RELAY_SOURCES": str(registry_path), "MEDICURIA_AUDIT_RELAY_CONFIG": str(active)}
    def relay(*mode, expected=0):
        return run([args.java, "-jar", args.relay_jar, *mode], env=env, expected=expected)
    def verify(status, code):
        result = run([args.cli, "audit-relay", "verify", "--approved-config", approved, "--relay-config", active,
                      "--source-registry", registry_path, "--json"], stdin=status, expected=code)
        return json.loads(result.stdout)
    authority = relay("source-authority", source["key"]).stdout
    with psycopg.connect(**database, autocommit=True) as connection:
        connection.execute(authority, prepare=False)

    write_json(active, {**config, "sources": []})
    assert "relay_sources_not_configured" in relay("run-once", expected=78).stderr
    assert "relay_sources_not_configured" in relay("status", expected=78).stderr
    omitted = verify("[]", 3)
    assert omitted["observedExpectedStreams"] == 0 and len(omitted["gaps"]) == 2
    print("Omitted source: live worker refused its empty configuration; SEDM refused both absent pairs.")

    write_json(active, config)
    waiting = json.loads(relay("status", expected=2).stdout)
    assert len(waiting) == 2 and all(row["lastError"] == "SOURCE_NOT_POLLED" for row in waiting)
    attempt = relay("run-once")
    assert "SOURCE_CAPTURE_FAILED" not in attempt.stderr
    two = relay("status").stdout
    quiet = verify(two, 0)
    assert quiet["observedWithNoDeliveries"] == 2 and quiet["sourcePollFreshness"] == "UNVERIFIED"
    print("Quiet authorized source: two facilities observed after real successful reads of the empty FORCE-RLS source.")

    write_json(active, {**config, "sources": []})
    assert "relay_sources_not_configured" in relay("status", expected=78).stderr
    stale = verify(two, 3)
    assert stale["observedExpectedStreams"] == 2 and all("SOURCE_NOT_CONFIGURED" in g["reasons"] for g in stale["gaps"])
    print("Stale persisted streams: active configuration lost its reader; both previously created streams refused.")

    write_json(active, config)
    with psycopg.connect(**database, autocommit=True) as connection:
        connection.execute("REVOKE SELECT ON medicuria_privacy.audit_events FROM medicuria_audit_relay_reader")
    assert "SOURCE_CAPTURE_FAILED" in relay("run-once").stderr
    failed = relay("status", expected=2).stdout
    assert all(r["lastFailedPollAt"] and r["lastSuccessfulPollAt"] for r in json.loads(failed))
    outage = verify(failed, 0)
    assert outage["coverageState"] == "COVERAGE_OBSERVED" and outage["sourcePollFreshness"] == "UNVERIFIED"
    print("Reader outage after capture: live status exited 2 with persisted failure and last-success times in both scopes.")
    with psycopg.connect(**database, autocommit=True) as connection:
        connection.execute(authority, prepare=False)
    assert "SOURCE_CAPTURE_FAILED" not in relay("run-once").stderr
    assert verify(relay("status").stdout, 0)["observedExpectedStreams"] == 2
    print("Reader restored: a new relay process completed its source pass and both scoped streams reconciled.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("cli", "java", "relay-jar", "pg-bin"):
        parser.add_argument("--" + name, required=True, type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as directory:
        work = Path(directory)
        admin = secrets.token_hex(24)
        admin_path = work / "database-password"
        admin_path.write_text(admin, encoding="ascii")
        data = work / "pg"
        print("Initializing disposable PostgreSQL 18.6 on loopback.", flush=True)
        run([args.pg_bin / "initdb", "-D", data, "-U", "postgres", "--locale=C", "--encoding=UTF8",
             "--auth=scram-sha-256", "--pwfile", admin_path])
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        ctl = [args.pg_bin / "pg_ctl", "-D", data, "-w", "-t", "30"]
        try:
            run([*ctl, "-l", work / "postgres.log", "-o", f"-h 127.0.0.1 -p {port}", "start"])
            print("Disposable PostgreSQL started.", flush=True)
            exercise(args, work, port, admin)
        finally:
            if (data / "postmaster.pid").exists():
                run([*ctl, "-m", "fast", "stop"])


if __name__ == "__main__":
    main()
