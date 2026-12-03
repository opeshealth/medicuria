#!/usr/bin/env python3
"""Explicitly authorized, disposable OpenBao protocol test with generated synthetic keys."""
from __future__ import annotations
import argparse
import base64
import hashlib
import importlib.util
import json
import os
import re
from pathlib import Path
import secrets
import subprocess
import tempfile
import time
import uuid

HERE = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("transit_test_build", HERE / "build.py")
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)
PYTHON_IMAGE = "python@sha256:593bd06efe90efa80dc4eee3948be7c0fde4134606dd40d8dd8dbcade98e669c"
JAVA_IMAGE = "eclipse-temurin@sha256:a98128a57de944a72bd31fbc79b898edd5a5864d3652071d5bbd2160ab7d7dce"


def command(*args, **kwargs):
    return subprocess.run(list(map(str, args)), capture_output=True, text=True, check=True, timeout=90, **kwargs).stdout


def execute(image: str) -> dict:
    if "@sha256:" not in image:
        raise ValueError("A supplier digest-pinned OpenBao image is required")
    name = "medicuria-sedm-kms-" + uuid.uuid4().hex[:12]
    network = name + "-network"
    volume = name + "-credentials"
    container_created = False
    network_created = False
    volume_created = False
    with tempfile.TemporaryDirectory(prefix="medicuria-transit-managed-") as temp:
        directory = Path(temp)
        build = directory / "build"
        jar = builder.build(build)
        home = builder.jdk_home()
        fixture = directory / "fixture"
        fixture.mkdir()
        (fixture / "password.txt").write_text(secrets.token_urlsafe(24), encoding="utf-8")
        options = ["-storepass:file", str(fixture / "password.txt")]
        command(home / "bin/keytool", "-genkeypair", "-alias", "fixture", "-keyalg", "RSA", "-keysize", "2048", "-validity", "1", "-ext", "SAN=dns:localhost,dns:kms-provider,ip:127.0.0.1", "-dname", "CN=kms-provider", "-storetype", "PKCS12", "-keystore", fixture / "client.p12", *options)
        command(home / "bin/keytool", "-exportcert", "-rfc", "-alias", "fixture", "-keystore", fixture / "client.p12", "-file", fixture / "ca.pem", *options)
        testclasses = directory / "testclasses"
        testclasses.mkdir()
        command(home / "bin/javac", "--release", "25", "-cp", build / "classes", "-d", testclasses, HERE / "tests/KeyMaterialExport.java", HERE / "tests/ManagedResolveProbe.java")
        classpath = os.pathsep.join(map(str, [testclasses, build / "classes", jar]))
        command(home / "bin/java", "-cp", classpath, "org.medicuria.sedm.kms.KeyMaterialExport", fixture)
        configuration = '''disable_mlock = true
api_addr = "https://127.0.0.1:8200"
storage "inmem" {}
audit "file" "sedm-test" {
  options {
    file_path = "/tmp/sedm-audit.json"
    mode = "0600"
    log_raw = "false"
  }
}
listener "tcp" {
  address = "0.0.0.0:8200"
  tls_cert_file = "/fixture/ca.pem"
  tls_key_file = "/fixture/client-key.pem"
  tls_client_ca_file = "/fixture/ca.pem"
  tls_require_and_verify_client_cert = true
}
'''
        (fixture / "server.hcl").write_text(configuration, encoding="utf-8")
        token = ""
        endpoint = "https://kms-provider:8200"

        def private_files(payload):
            return command("docker", "run", "--rm", "--network", "none", "--read-only", "--log-driver", "none", "--cap-drop", "ALL", "-i", "-v", f"{fixture}:/source:ro", "-v", f"{volume}:/fixture", "-v", f"{HERE / 'tests'}:/tests:ro", PYTHON_IMAGE, "python", "/tests/container_private_files.py", input=json.dumps(payload))

        def api(path, payload=None, authenticated=True, method=None):
            request = {"path": path, "payload": payload, "method": method, "token": token if authenticated else ""}
            output = command("docker", "run", "--rm", "--network", network, "--read-only", "--log-driver", "none", "--cap-drop", "ALL", "-i", "-v", f"{volume}:/fixture:ro", "-v", f"{HERE / 'tests'}:/tests:ro", PYTHON_IMAGE, "python", "/tests/container_https_client.py", input=json.dumps(request))
            response = json.loads(output)
            if response["status"] not in (200, 204): raise RuntimeError("isolated provider request failed with status " + str(response["status"]) + ": " + " | ".join(response.get("errors", [])))
            return response["body"]

        try:
            command("docker", "network", "create", "--internal", "--label", "medicuria.sedm-test=true", network)
            network_created = True
            command("docker", "volume", "create", "--label", "medicuria.sedm-test=true", volume)
            volume_created = True
            private_files({"copy": ["password.txt", "client.p12", "ca.pem", "client-key.pem", "server.hcl"]})
            command("docker", "run", "--detach", "--name", name, "--network", network, "--network-alias", "kms-provider", "--memory", "512m", "--cpus", "1", "--user", "0:0", "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "-v", f"{volume}:/fixture:ro", "--entrypoint", "bao", image, "server", "-config=/fixture/server.hcl")
            container_created = True
            for attempt in range(40):
                details = json.loads(command("docker", "inspect", name))[0]
                if details["State"]["Status"] in {"exited", "dead"}:
                    # This branch runs before initialization or credential issuance.
                    # Surface bounded startup errors, never inspect environment or keys.
                    logs = command("docker", "logs", "--tail", "30", name)
                    safe_lines = [line for line in logs.splitlines() if re.search(r"(?i)(error|failed|unsupported)", line)]
                    safe_lines = [re.sub(r"(?i)(token|password|unseal)[=: ]+\S+", r"\1=[redacted]", line)[:240] for line in safe_lines]
                    raise RuntimeError("isolated provider exited before initialization: " + " | ".join(safe_lines))
                if details["State"]["Status"] == "running":
                    break
                time.sleep(0.5)
            for attempt in range(40):
                try:
                    api("/v1/sys/init", authenticated=False)
                    break
                except RuntimeError:
                    if attempt == 39: raise RuntimeError("isolated provider did not become reachable")
                    time.sleep(0.5)
            initialization = api("/v1/sys/init", {"secret_shares": 1, "secret_threshold": 1}, authenticated=False, method="PUT")
            token = initialization["root_token"]
            api("/v1/sys/unseal", {"key": initialization["keys_base64"][0]}, authenticated=False)
            initialization.clear()
            api("/v1/sys/mounts/transit", {"type": "transit"})
            api("/v1/transit/keys/clinical-key", {"type": "aes256-gcm96", "derived": True, "exportable": False, "allow_plaintext_backup": False})
            purpose = base64.b64encode(b"clinical/longitudinal/v1").decode()
            data_key = api("/v1/transit/datakey/plaintext/clinical-key", {"bits": 256, "context": purpose})["data"]
            expected_digest = hashlib.sha256(base64.b64decode(data_key.pop("plaintext"))).hexdigest()
            policy = 'path "transit/keys/clinical-key" { capabilities = ["read"] }\npath "transit/decrypt/clinical-key" { capabilities = ["update"] }'
            api("/v1/sys/policies/acl/sedm-kms", {"policy": policy}, method="PUT")
            workload_token = api("/v1/auth/token/create", {"policies": ["sedm-kms"], "no_default_policy": True, "ttl": "5m", "renewable": False})["auth"]["client_token"]
            private_files({"write": {"token.txt": workload_token, "receipts.txt": "clinical/longitudinal/v1=clinical-key|" + data_key["ciphertext"] + "\n"}})
            environment = {}
            environment.update({
                "MEDICURIA_KMS_TRANSIT_ENDPOINT": endpoint,
                "MEDICURIA_KMS_TRANSIT_CA_FILE": "/fixture/ca.pem",
                "MEDICURIA_KMS_TRANSIT_CLIENT_KEYSTORE_FILE": "/fixture/client.p12",
                "MEDICURIA_KMS_TRANSIT_CLIENT_PASSWORD_FILE": "/fixture/password.txt",
                "MEDICURIA_KMS_TRANSIT_TOKEN_FILE": "/fixture/token.txt",
                "MEDICURIA_KMS_TRANSIT_RECEIPTS_FILE": "/fixture/receipts.txt",
                "MEDICURIA_TEST_EXPECTED_SHA256": expected_digest,
            })
            probe = ["docker", "run", "--rm", "--network", network, "--read-only", "--log-driver", "none", "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "-v", f"{directory}:/work:ro", "-v", f"{volume}:/fixture:ro"]
            for setting, value in environment.items(): probe.extend(["--env", setting + "=" + value])
            probe.extend(["--entrypoint", "java", JAVA_IMAGE, "-cp", "/work/testclasses:/work/build/classes:/work/build/medicuria-transit-kms-adapter.jar", "org.medicuria.sedm.kms.ManagedResolveProbe"])
            success = subprocess.run(probe, capture_output=True, text=True, timeout=30)
            if success.returncode != 0 or not json.loads(success.stdout)["keyResolutionVerified"]: raise RuntimeError("managed provider resolution failed")
            api("/v1/auth/token/revoke", {"token": workload_token})
            denied = subprocess.run(probe, capture_output=True, text=True, timeout=30)
            if denied.returncode != 78 or json.loads(denied.stdout)["keyResolutionVerified"]: raise RuntimeError("revoked workload credential was accepted")
            audit = command("docker", "exec", name, "cat", "/tmp/sedm-audit.json")
            if "transit/decrypt/clinical-key" not in audit: raise RuntimeError("transit audit evidence absent")
            if workload_token in audit or token in audit: raise RuntimeError("provider audit exposed unredacted credential")
            return {"provider": "OpenBao", "image": image, "javaImage": JAVA_IMAGE, "pythonImage": PYTHON_IMAGE, "managedTransitResolve": "passed", "revokedCredentialDenied": "passed", "auditRecordVerified": "passed", "network": "dedicated internal Docker network, no host ports, provider and clients without external egress", "productionAccepted": False, "limitations": ["synthetic ephemeral in-memory provider", "real hospital custody/recovery/HA not qualified", "existing clinical resolver cache policy remains an integration gate"]}
        finally:
            token = ""
            if container_created: command("docker", "rm", "--force", name)
            if volume_created: command("docker", "volume", "rm", volume)
            if network_created: command("docker", "network", "rm", network)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--execute-disposable", action="store_true")
    parser.add_argument("--image", required=True)
    args = parser.parse_args()
    if not args.execute_disposable: parser.error("explicit --execute-disposable required")
    print(json.dumps(execute(args.image), indent=2))
