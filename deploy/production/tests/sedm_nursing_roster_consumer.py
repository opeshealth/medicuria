"""Run the real M10 reader with Helm-rendered environment and read-only file paths in an isolated container."""
import argparse
import base64
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
import uuid

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.x509.oid import NameOID

import sedm_nursing_roster as chart


def b64(raw):
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def token(env, facility):
    now = int(time.time())
    claims = {"iss": env["MEDICURIA_M10_ROSTER_ISSUER"], "aud": env["MEDICURIA_M10_ROSTER_AUDIENCE"],
              "exp": now + 300, "medicuria_grant_expires": now + 300, "sub": env["MEDICURIA_M10_ROSTER_SERVICE_ACTOR_ID"],
              "medicuria_cell": env["MEDICURIA_CELL_ID"], "medicuria_facility": facility,
              "medicuria_permissions": ["m24:shift_authority_read"]}
    def encode(value):
        return b64(json.dumps(value, separators=(",", ":")).encode("ascii"))
    payload = encode({"alg": "RS256", "typ": "JWT"}) + "." + encode(claims)
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    return payload + "." + b64(key.sign(payload.encode("ascii"), padding.PKCS1v15(), hashes.SHA256()))


def tls_fixture(host):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, host)])
    now = datetime.now(timezone.utc)
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name).serial_number(x509.random_serial_number())
            .not_valid_before(now - timedelta(minutes=5)).not_valid_after(now + timedelta(hours=1))
            .public_key(key.public_key()).add_extension(x509.SubjectAlternativeName([x509.DNSName(host)]), False)
            .sign(key, hashes.SHA256()))
    return pkcs12.serialize_key_and_certificates(b"tls", key, cert, None, serialization.BestAvailableEncryption(b"test-only"))


def verify(args):
    classes = args.consumer_classes.resolve()
    if not (classes / "org/medicuria/nursing/M24PublishedRoster.class").is_file():
        raise SystemExit("Compile clinical-core from the M10 published-roster implementation before running this smoke test.")
    chart.HELM = args.helm
    docs = chart.documents({"nursingRoster": chart.ROSTER, "services": {"hr-payroll-core": chart.HR},
                            "cell": {"id": str(uuid.uuid4()), "tenantId": str(uuid.uuid4())}})
    pod = chart.resource(docs, "Deployment", "clinical-core")["spec"]["template"]["spec"]
    container = pod["containers"][0]
    env = {entry["name"]: entry["value"] for entry in container["env"]
           if entry["name"].startswith("MEDICURIA_M10_ROSTER_") or entry["name"] in ("MEDICURIA_CELL_ID", "MEDICURIA_CELL_TENANT_ID")}
    mount = next(m for m in container["volumeMounts"] if m["mountPath"] == env["MEDICURIA_M10_ROSTER_TOKEN_DIR"])
    sources = next(v for v in pod["volumes"] if v["name"] == mount["name"])["projected"]["sources"]
    source = Path(__file__).with_name("M10RosterProjectionProbe.java")
    with tempfile.TemporaryDirectory(prefix="m10-chart-probe-") as temp:
        directory = Path(temp)
        projected = directory / "projected"
        projected.mkdir()
        credential = token(env, chart.FACILITIES[0])
        # The second facility deliberately receives the first facility's credential.
        for src in sources:
            for item in src["secret"]["items"]:
                (projected / item["path"]).write_text(credential, encoding="ascii")
        (directory / "expected").write_text(credential, encoding="ascii")
        (directory / "tls.p12").write_bytes(tls_fixture(chart.HR["host"]))
        shutil.copyfile(source, directory / source.name)
        command = ["docker", "run", "--rm", "--pull=never", "--network", "none", "--read-only",
                   "--tmpfs", "/tmp:rw,noexec,nosuid,size=128m", "--add-host", chart.HR["host"] + ":127.0.0.1",
                   "--cap-drop=ALL", "--cap-add=NET_BIND_SERVICE", "--entrypoint", "java",
                   "--mount", f"type=bind,src={directory},dst=/fixtures,readonly",
                   "--mount", f"type=bind,src={projected},dst={mount['mountPath']},readonly",
                   "--mount", f"type=bind,src={classes},dst=/classes,readonly"]
        for name, value in env.items():
            command.extend(["-e", f"{name}={value}"])
        subprocess.run(command + [args.jdk_image, "--class-path", "/classes", "/fixtures/" + source.name, *chart.FACILITIES],
                       check=True, timeout=90)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--consumer-classes", required=True, type=Path)
    parser.add_argument("--jdk-image", required=True, help="Locally installed Linux JDK 25 image")
    parser.add_argument("--helm", default="helm")
    verify(parser.parse_args())
