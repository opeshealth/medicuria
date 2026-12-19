"""Exercise the worker chart process and status commands with real worker jars and PostgreSQL.

Build analytics-feed, audit-relay, insurance-core and specialty-core as medicuria-review/chart-<name>:local.
Supply the rendered CI chart as the first argument.
The isolated instance holds one empty real M32 source, scoped reader logins and throwaway credentials.
Requires Docker, PyYAML and the pinned PostgreSQL image. No host ports are published.
"""
import json
import os
import secrets
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from uuid import uuid4

import yaml

ROOT = Path(__file__).resolve().parents[3]
POSTGRES = "postgres@sha256:e3d24f6906d0760bf4da0dae872415391ededefad23fd471c47dc53b0ddf3c42"
MOUNT = "/run/medicuria/worker/"
OPTIONS_FILE = "/run/medicuria/trust/jvm-trust.options"
WORKERS = ("analytics-feed", "audit-relay")
GATED_SERVICES = ("insurance-core", "specialty-core")


def docker(*args, stdin=None, check=True):
    result = subprocess.run(["docker", *args], input=stdin, capture_output=True, text=True, timeout=120)
    if result.returncode and check:
        # Commands may contain ephemeral test credentials.
        raise RuntimeError("docker command failed: " + result.stderr[-600:])
    return result


def wait_for(check, reason):
    for _ in range(60):
        if check():
            return
        time.sleep(1)
    raise RuntimeError(reason)


def write_private(path, text):
    """Create a throwaway credential file once, never overwriting, inside the private (0700) scratch directory.

    Mode 0644 is the narrowest the containers can use: they run as uid 10001, not the runner's uid, and only reach the
    file through a read-only bind mount. Other host users cannot traverse the 0700 scratch directory.
    """
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o644)
    with os.fdopen(fd, "w", encoding="utf-8") as handle:
        handle.write(text)


def trust_options(directory, credential):
    """Write the argument file that the ExternalSecret template projects and return its mount."""
    path = directory / ("jvm-trust-" + secrets.token_hex(4) + ".options")
    write_private(path, '"-Djavax.net.ssl.trustStorePassword=' + credential + '"')
    return ["--mount", f"type=bind,source={path},target={OPTIONS_FILE},readonly"]


def exercise(workload, db, root, db_credential, reader_credential):
    name = workload["metadata"]["name"]
    feed = name == "analytics-feed"
    role = "medicuria_" + name.replace("-", "_") + "_runtime"
    reader = "medicuria_" + name.replace("-", "_") + "_reader"
    image = "medicuria-review/chart-" + name + ":local"
    container = workload["spec"]["template"]["spec"]["containers"][0]
    env = {e["name"]: e["value"] for e in container["env"] if "value" in e}
    registry_path = next(v for k, v in env.items() if k.endswith("_SOURCES"))
    fixture = root / name
    fixture.mkdir()
    registry = json.loads((ROOT / "services" / name / "config" / Path(registry_path).name).read_text())
    registry["sources"] = [s for s in registry["sources"] if s["key"] == "m32.privacy"]
    if len(registry["sources"]) != 1:
        raise RuntimeError("published registry missing the focused M32 source")
    registry_file = root / Path(registry_path).name
    registry_file.write_text(json.dumps(registry))
    jdbc = "jdbc:postgresql://127.0.0.1:5432/postgres"
    source = {"jdbcUrl": jdbc, "username": reader, "passwordFile": MOUNT + "source-privacy-password", "key": "m32.privacy"}
    state = {"jdbcUrl": jdbc, "username": role, "passwordFile": MOUNT + "db-password"}
    config = {"scopes": [{"cell": str(uuid4()), "facility": str(uuid4())}], "sources": [source], "token": {
        "endpoint": "https://issuer.invalid/token", "clientId": name, "clientSecretFile": MOUNT + "oidc-client-secret", "audience": name}}
    if feed:
        config.update(feedDatabase=state, analyticsBaseUrl="https://analytics.invalid")
    else:
        config.update(relayDatabase=state, auditBaseUrl="https://audit.invalid",
                      signing={"keyId": "disposable", "privateKeyFile": MOUNT + "signing-private-key"})
        pem = docker("exec", db, "openssl", "genpkey", "-algorithm", "Ed25519").stdout
        write_private(fixture / "signing-private-key", pem)
    (fixture / "config.json").write_text(json.dumps(config))
    write_private(fixture / "db-password", db_credential)
    write_private(fixture / "source-privacy-password", reader_credential)
    write_private(fixture / "oidc-client-secret", secrets.token_hex(24))
    opts = ["--network", "container:" + db, "--read-only", "--cap-drop=ALL", "--security-opt", "no-new-privileges",
            "--tmpfs", "/tmp", "--mount", f"type=bind,source={fixture},target={MOUNT.rstrip('/')},readonly",
            "--mount", f"type=bind,source={registry_file},target={registry_path},readonly"]
    trust_credential = "space " + secrets.token_hex(12)
    opts += trust_options(root, trust_credential)
    for key, value in env.items():
        opts.extend(("--env", key + "=" + value))
    command = container["command"] + container["args"]
    prefix = ["--entrypoint", command[0], image]
    def sql(query):
        return docker("exec", "-i", db, "psql", "-XAqt", "-U", "postgres", "-v", "ON_ERROR_STOP=1", stdin=query).stdout.strip()
    sql("CREATE ROLE " + reader + " LOGIN NOINHERIT PASSWORD '" + reader_credential + "';")
    authority = docker("run", "--rm", *opts, "--entrypoint", "java", image, "-jar", "/app/app.jar", "source-authority", "m32.privacy")
    sql(authority.stdout)
    for required in (["source-privacy-password", "oidc-client-secret", "db-password"] + ([] if feed else ["signing-private-key"])):
        path = fixture / required
        hidden = root / ("missing-" + required)
        path.rename(hidden)
        try:
            denied = docker("run", "--rm", *opts, *prefix, *command[1:], check=False)
            if denied.returncode != 78 or not any(marker in denied.stderr for marker in ("secret_unreadable", "signing_key_unusable")):
                raise RuntimeError(name + " accepted or misreported a missing " + required)
        finally:
            hidden.rename(path)
    process = db + "-" + name
    try:
        docker("run", "-d", "--name", process, *opts, *prefix, *command[1:])
        table = "medicuria_analytics_feed.cursors" if feed else "medicuria_audit_relay.streams"
        # Since M28 became the source registry (asked before every pass), a feed with no M28 reachable stores its scoped cursor
        # with the coded error M28_UNREACHABLE and sends nothing: fail closed. This test has no M28 (analytics.invalid), so that
        # stored, coded row is the expected start-up proof.
        healthy = " AND last_success_at IS NULL AND last_error = 'M28_UNREACHABLE'" if feed else ""
        try:
            wait_for(lambda: sql("SELECT count(*) FROM " + table + " WHERE source_key='m32.privacy'" + healthy) == "1",
                     name + " did not store scoped progress")
        except RuntimeError:
            # Say why: the worker's own last lines and the stored row. Both hold codes and counts only, never a credential.
            print(name + " stored: " + sql("SELECT row_to_json(t) FROM " + table + " t WHERE source_key='m32.privacy'")[:600], file=sys.stderr)
            print(name + " said: " + docker("logs", "--tail", "25", process, check=False).stderr[-2500:], file=sys.stderr, flush=True)
            raise
        # The feed's status exits 2 while a source carries an error (here M28_UNREACHABLE), and still prints its rows.
        status = docker("exec", process, *container["livenessProbe"]["exec"]["command"], check=not feed)
        rows = json.loads(status.stdout)
        if feed and (status.returncode != 2 or rows[0].get("lastError") != "M28_UNREACHABLE"):
            raise RuntimeError(name + " did not report its M28 registry error in its status")
        if len(rows) != 1 or (not feed and rows[0].get("captureBlockedCode") is not None):
            raise RuntimeError(name + " did not expose the expected status")
        if trust_credential in docker("exec", process, "cat", "/proc/1/cmdline").stdout:
            raise RuntimeError(name + " exposes the trust-store password on its command line")
        logs = docker("logs", process)
        if "SOURCE_CAPTURE_FAILED" in logs.stderr or "SOURCE_READ_FAILED" in logs.stderr:
            raise RuntimeError(name + " could not read the scoped source")
        print(f"{name}: normal bootstrap, scoped PostgreSQL state, status and {3 if feed else 4} missing files verified", flush=True)
    finally:
        docker("rm", "-fv", process, check=False)


def check_gated_image_entrypoints(scratch, deployments):
    service_file = scratch / "service.env"
    service_file.write_bytes(b"export JAVA_OPTS=-version\n")
    mount = "type=bind,source=" + str(service_file) + ",target=/run/medicuria/service.env,readonly"
    options = ["run", "--rm", "--network", "none", "--read-only", "--tmpfs", "/tmp"]
    for service in GATED_SERVICES:
        image = "medicuria-review/chart-" + service + ":local"
        synthetic = docker(*options, "--mount", mount, image)
        if 'openjdk version "25' not in synthetic.stderr:
            raise RuntimeError(service + " failed to source the synthetic service.env")
        container = deployments[service]["spec"]["template"]["spec"]["containers"][0]
        env = {setting["name"]: setting for setting in container["env"]}
        if "JAVA_OPTS" in env or container.get("command") or "@" + OPTIONS_FILE not in container["args"]:
            raise RuntimeError(service + " must use its image entrypoint with structured JVM arguments")
        # The stand-in contains whitespace and shell metacharacters.
        stand_in = "two words * $HOME " + secrets.token_hex(8)
        args = container["args"]
        # Version mode starts the real image JVM without serving clinical routes. Keep property output private.
        probe = docker(*options, *trust_options(scratch, stand_in), image, *args, "-XshowSettings:properties", "-version", check=False)
        properties = {line.strip() for line in probe.stderr.splitlines()}
        if (probe.returncode or 'openjdk version "25' not in probe.stderr
                or "javax.net.ssl.trustStorePassword = " + stand_in not in properties
                or "javax.net.ssl.trustStore = /run/medicuria/trust/truststore.p12" not in properties
                or "javax.net.ssl.trustStoreType = PKCS12" not in properties):
            raise RuntimeError(service + " did not preserve its rendered Java 25 TLS settings")
        print(service + ": synthetic mount and production JVM arguments verified", flush=True)


def main(rendered):
    docs = list(yaml.safe_load_all(Path(rendered).read_text(encoding="utf-8-sig")))
    deployments = {d["metadata"]["name"]: d for d in docs if d and d["kind"] == "Deployment"}
    if not set((*WORKERS, *GATED_SERVICES)) <= deployments.keys():
        raise RuntimeError("render the two workers and both gated image deployments with the CI fixture")
    name = "medicuria-worker-check-" + secrets.token_hex(5)
    try:
        docker("run", "-d", "--name", name, "--network", "none", "-e", "POSTGRES_PASSWORD=" + secrets.token_hex(24), POSTGRES)
        wait_for(lambda: docker("exec", name, "pg_isready", "-h", "127.0.0.1", check=False).returncode == 0, "PostgreSQL unavailable")
        passwords = {}
        for service in ("privacy-core", *WORKERS):
            role = "medicuria_privacy_runtime" if service == "privacy-core" else "medicuria_" + service.replace("-", "_") + "_runtime"
            passwords[service] = secrets.token_hex(24)
            sql = ["CREATE ROLE " + role + " LOGIN NOINHERIT PASSWORD '" + passwords[service] + "';"]
            sql.extend(p.read_text(encoding="utf-8-sig") for p in sorted((ROOT / "services" / service / "db/migration").glob("V*.sql"), key=lambda f: int(f.name[1:].split("__")[0])))
            docker("exec", "-i", name, "psql", "-Xq", "-U", "postgres", "-v", "ON_ERROR_STOP=1", stdin="\n".join(sql))
        with tempfile.TemporaryDirectory() as scratch:
            check_gated_image_entrypoints(Path(scratch), deployments)
            for worker in WORKERS:
                exercise(deployments[worker], name, Path(scratch), passwords[worker], secrets.token_hex(24))
    finally:
        docker("rm", "-fv", name, check=False)


if __name__ == "__main__":
    main(sys.argv[1])
