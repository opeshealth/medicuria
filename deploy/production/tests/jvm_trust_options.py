"""Render the real trust template with esoctl and verify its result with Java 25."""
import argparse
import base64
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

import yaml

CHART = Path(__file__).resolve().parents[1] / "chart" / "synqoria"
OPTIONS_FILE = "/run/synqoria/trust/jvm-trust.options"
OPTIONAL = {"hr-payroll-core": {"minRestHours": "1"},
            "nutrition-core": {"allergyMaxAgeHours": "1", "mealWindowMinutes": "1"},
            "pharmacy-core": {}}
PROBE = """import java.nio.file.*;
class TrustProbe {
    public static void main(String[] args) throws Exception {
        if (Runtime.version().feature() != 25
                || !Files.readString(Path.of(args[0])).equals(System.getProperty("javax.net.ssl.trustStorePassword"))
                || !"PKCS12".equals(System.getProperty("javax.net.ssl.trustStoreType"))
                || !"/run/synqoria/trust/truststore.p12".equals(System.getProperty("javax.net.ssl.trustStore"))) {
            throw new AssertionError("Java trust settings");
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
    assert {field["secretKey"] for field in trust["spec"]["data"]} == {"truststore-password", "truststore.p12", "db-ca.pem"}
    expected = {name for name, settings in defaults["services"].items() if settings["enabled"]} | set(OPTIONAL) | {"clinical-core"}
    pods = {d["metadata"]["name"]: d["spec"]["template"]["spec"] for d in docs if d["kind"] == "Deployment"}
    options = set()
    for name in sorted(expected):
        pod = pods[name]
        app = pod["containers"][0]
        assert "command" not in app and "args" not in app, name + " must retain the effective image entrypoint"
        assert any(m.get("mountPath") == "/run/synqoria/trust" and m.get("readOnly") and
                   any(v["name"] == m["name"] and v.get("secret", {}).get("secretName") == "rel-trust"
                       for v in pod["volumes"]) for m in app["volumeMounts"]), name
        env = {v["name"]: v for v in app["env"]}
        assert not any(k.endswith("_AUTHORIZATION_REF") for k in env), name
        options.add(env["JAVA_OPTS"]["value"])
    assert len(options) == 1, "expected identical shared TLS options"
    flags = options.pop().split()
    assert "@" + OPTIONS_FILE in flags and not any("Password=" in f for f in flags)
    return trust, flags, len(expected)


def main(helm, esoctl, java):
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        trust, options, count = render(helm, root)
        manifest, values = root / "trust.json", root / "data.json"
        manifest.write_text(json.dumps(trust))
        (root / "TrustProbe.java").write_text(PROBE)
        invoke = [esoctl, "template", "--source-templated-object", str(manifest), "--source-secret-data-file", str(values)]
        samples = ["plain", "  two words * $HOME # & ' \" < > \\\\  ", "tab\tline\nCR\rFF\f",
                   "fin\\", "café – soins", "\"\n-Dunexpected=true\n#"]
        round_trips = 0
        for password in [*samples, "", None, "zero\x00byte"]:
            inputs = {} if password is None else {"truststore-password": base64.b64encode(password.encode()).decode()}
            values.write_text(json.dumps(inputs))
            result = subprocess.run(invoke, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30)
            if not password or "\x00" in password:
                assert result.returncode, "invalid input must be rejected by the template"
                continue
            if result.returncode:
                raise RuntimeError("ESO rejected a valid synthetic trust fixture")
            secret = yaml.safe_load(result.stdout)
            (root / "jvm-trust.options").write_bytes(base64.b64decode(secret["data"]["jvm-trust.options"], validate=True))
            if os.name == "nt" and not password.isascii():
                # Windows launchers use the machine code page. The Linux image reads the projected UTF-8 file.
                assert password.encode() in (root / "jvm-trust.options").read_bytes()
                continue
            (root / "expected.txt").write_bytes(password.encode())
            flags = ["@jvm-trust.options" if f == "@" + OPTIONS_FILE else f for f in options]
            if os.name == "nt":
                flags.remove("-XX:+UseContainerSupport")  # The actual Linux lane exercises this flag.
            checked = subprocess.run([java, *flags, "TrustProbe.java", "expected.txt"], cwd=root,
                                     stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=45)
            if checked.returncode:
                raise RuntimeError("Java did not receive the exact synthetic trust settings")
            round_trips += 1
        print(f"{count} rendered JVM workloads, {round_trips} Java 25 round trips, 3 invalid secret cases passed")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--helm", required=True)
    parser.add_argument("--esoctl", required=True)
    parser.add_argument("--java", default=shutil.which("java"))
    args = parser.parse_args()
    main(str(Path(args.helm).resolve()), str(Path(args.esoctl).resolve()), args.java)
