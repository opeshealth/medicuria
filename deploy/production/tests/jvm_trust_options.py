"""Render the production trust template with esoctl and exercise its exact trust anchor with Java 25."""
import argparse
import base64
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

import yaml

CHART = Path(__file__).resolve().parents[1] / "chart" / "medicuria"
TRUST = "/run/medicuria/trust"
OPTIONS_FILE = TRUST + "/jvm-trust.options"
OPTIONAL = {"hr-payroll-core": {"minRestHours": "1"},
            "nutrition-core": {"allergyMaxAgeHours": "1", "mealWindowMinutes": "1"},
            "pharmacy-core": {}}
SOURCE_KEYS = {"truststore-password", "truststore.p12", "db-ca.pem"}
PROBE = """import java.nio.file.*;
import java.security.*;
import java.security.cert.*;
import java.util.*;
import javax.net.ssl.*;
class TrustProbe {
    public static void main(String[] args) throws Exception {
        String password = System.getProperty("javax.net.ssl.trustStorePassword");
        if (Runtime.version().feature() != 25 || !Files.readString(Path.of("expected.txt")).equals(password)
                || !"PKCS12".equals(System.getProperty("javax.net.ssl.trustStoreType"))
                || !args[0].equals(System.getProperty("javax.net.ssl.trustStore"))) {
            throw new AssertionError("Java trust settings");
        }
        if (args.length > 1) {
            try (var stream = Files.newInputStream(Path.of(args[1]))) {
                var expected = CertificateFactory.getInstance("X.509").generateCertificate(stream);
                var trust = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
                trust.init((KeyStore) null); // JSSE reads the configured store, including any default fallback.
                var manager = (X509TrustManager) trust.getTrustManagers()[0];
                if (!Arrays.asList(manager.getAcceptedIssuers()).equals(List.of(expected))) {
                    throw new AssertionError("JSSE did not select the fixture CA exclusively");
                }
            }
        }
    }
}
"""


def render(helm, root):
    fixture = yaml.safe_load((CHART / "ci/render-values.yaml").read_text())
    defaults = yaml.safe_load((CHART / "values.yaml").read_text())
    for name, governed in OPTIONAL.items():
        fixture["services"][name] = {
            "enabled": True, "host": name + ".render.invalid", "oidcAudience": "render-" + name,
            "image": {"repository": "render.invalid/" + name, "digest": "sha256:" + "0" * 64},
        }
        if governed:
            fixture["services"][name]["governed"] = governed
    values = root / "values.json"
    values.write_text(json.dumps(fixture))
    result = subprocess.check_output([helm, "template", "rel", str(CHART), "-f", str(values)], timeout=45)
    docs = [d for d in yaml.safe_load_all(result) if d]
    trust = next(d for d in docs if d["kind"] == "ExternalSecret" and d["metadata"]["name"] == "rel-trust")
    assert trust["spec"]["target"]["template"]["mergePolicy"] == "Merge"
    assert {field["secretKey"] for field in trust["spec"]["data"]} == SOURCE_KEYS
    expected = {name for name, settings in defaults["services"].items() if settings["enabled"]} | set(OPTIONAL) | {"clinical-core"}
    pods = {d["metadata"]["name"]: d["spec"]["template"]["spec"] for d in docs if d["kind"] == "Deployment"}
    options = set()
    for name, pod in pods.items():
        app = pod["containers"][0]
        mounts = [m for m in app.get("volumeMounts", []) if m["mountPath"] == TRUST]
        if name in expected:
            assert "command" not in app and "args" not in app and mounts, name
            env = {v["name"]: v for v in app["env"]}
            assert not any(k.endswith("_AUTHORIZATION_REF") for k in env), name
            options.add(env["JAVA_OPTS"]["value"])
        if mounts:
            assert len(mounts) == 1 and mounts[0]["readOnly"], name
            volume = next(v["secret"] for v in pod["volumes"] if v["name"] == mounts[0]["name"])
            assert volume["secretName"] == "rel-trust" and volume["optional"] is False, name
            keys = SOURCE_KEYS if name in {"audit-relay", "analytics-feed"} else SOURCE_KEYS | {"jvm-trust.options"}
            assert {v["key"]: v["path"] for v in volume["items"]} == {k: k for k in keys}, name
    assert expected <= pods.keys() and len(options) == 1
    flags = options.pop().split()
    assert "@" + OPTIONS_FILE in flags and not any("Password=" in f for f in flags)
    return trust, flags, len(expected)


def generate_store(root, java, password):
    keytool = Path(java).with_name("keytool.exe" if os.name == "nt" else "keytool")
    env = dict(os.environ, FIXTURE_STORE_PASSWORD=password)
    common = ["-storetype", "PKCS12", "-storepass:env", "FIXTURE_STORE_PASSWORD"]
    for args in [
        ["-genkeypair", "-alias", "fixture-ca", "-keyalg", "EC", "-groupname", "secp256r1",
         "-dname", "CN=Disposable JVM trust fixture", "-ext", "bc:c", "-keystore", "issuer.p12"],
        ["-exportcert", "-rfc", "-alias", "fixture-ca", "-keystore", "issuer.p12", "-file", "db-ca.pem"],
        ["-importcert", "-noprompt", "-alias", "fixture-ca", "-file", "db-ca.pem", "-keystore", "truststore.p12"],
    ]:
        subprocess.run([keytool, *args, *common], cwd=root, env=env, capture_output=True, check=True, timeout=45)
    return {name: (root / name).read_bytes() for name in ("truststore.p12", "db-ca.pem")}


def project(esoctl, root, materials, valid=True):
    data = {k: base64.b64encode(v).decode() for k, v in materials.items()}
    (root / "data.json").write_text(json.dumps(data))
    result = subprocess.run([esoctl, "template", "--source-templated-object", str(root / "trust.json"),
                             "--source-secret-data-file", str(root / "data.json")],
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30)
    if valid:
        if result.returncode:
            raise RuntimeError("ESO rejected a valid synthetic trust fixture")
        derived = yaml.safe_load(result.stdout)["data"]["jvm-trust.options"]
        (root / "jvm-trust.options").write_bytes(base64.b64decode(derived, validate=True))
    else:
        assert result.returncode, "ESO must refuse incomplete trust material"


def probe(java, root, options, password, load_store=False):
    (root / "expected.txt").write_bytes(password.encode())
    flags = ["@jvm-trust.options" if f == "@" + OPTIONS_FILE else f for f in options]
    if os.name == "nt":
        flags.remove("-XX:+UseContainerSupport")  # Linux runs the complete pod options.
    store = TRUST + "/truststore.p12"
    if load_store:
        store = str(root / "truststore.p12")
        flags[flags.index("-Djavax.net.ssl.trustStore=" + TRUST + "/truststore.p12")] = "-Djavax.net.ssl.trustStore=" + store
    args = [store, "db-ca.pem"] if load_store else [store]
    checked = subprocess.run([java, *flags, "TrustProbe.java", *args], cwd=root, capture_output=True, timeout=45)
    return checked.returncode == 0


def main(helm, esoctl, java):
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        trust, options, count = render(helm, root)
        (root / "trust.json").write_text(json.dumps(trust))
        (root / "TrustProbe.java").write_text(PROBE)
        store_password = "two words * $HOME # & ' \" back\\"
        materials = generate_store(root, java, store_password)
        samples = ["plain", store_password, "  spaces  ", "tab\tline\nCR\rFF\f", "café – soins", "\"\n-Dunexpected=true\n#"]
        round_trips = 0
        for password in samples:
            project(esoctl, root, {**materials, "truststore-password": password.encode()})
            if os.name == "nt" and not password.isascii():
                # The Windows launcher uses the machine code page. Linux consumes the projected UTF-8 bytes.
                assert password.encode() in (root / "jvm-trust.options").read_bytes()
                continue
            assert probe(java, root, options, password, load_store=password == store_password)
            round_trips += 1

        good = {**materials, "truststore-password": store_password.encode()}
        for key in sorted(SOURCE_KEYS):
            project(esoctl, root, {k: v for k, v in good.items() if k != key}, valid=False)
            project(esoctl, root, {**good, key: b""}, valid=False)
        project(esoctl, root, {**good, "truststore-password": b"zero\x00byte"}, valid=False)
        project(esoctl, root, {**good, "db-ca.pem": b" \t\n"}, valid=False)

        project(esoctl, root, good)
        path = root / "truststore.p12"
        for payload in (None, b"", b"unreadable store contents"):
            path.unlink(missing_ok=True)
            if payload is not None:
                path.write_bytes(payload)
            assert not probe(java, root, options, store_password, load_store=True)
        path.write_bytes(materials["truststore.p12"])
        project(esoctl, root, {**good, "truststore-password": b"wrong fixture password"})
        assert not probe(java, root, options, "wrong fixture password", load_store=True)
        print(f"{count} rendered JVM workloads, {round_trips} Java 25 round trips including a generated PKCS12, "
              "8 invalid ESO inputs and 4 rejected JSSE trust loads")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--helm", required=True)
    parser.add_argument("--esoctl", required=True)
    parser.add_argument("--java", default=shutil.which("java"))
    args = parser.parse_args()
    main(str(Path(args.helm).resolve()), str(Path(args.esoctl).resolve()), args.java)
