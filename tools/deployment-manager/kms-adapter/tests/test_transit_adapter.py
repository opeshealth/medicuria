# Proves the key-service adapter: a reproducible build without test keys, and a real mutual TLS connection that refuses wrong answers.
# Needs a Java compiler and the tools of the adapter's build.
from __future__ import annotations
import importlib.util
import hashlib
import json
import os
from pathlib import Path
import secrets
import subprocess
import tempfile
import unittest
import zipfile

HERE = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("sedm_transit_build", HERE / "build.py")
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


def private(path: Path):
    path.chmod(0o600)
    if os.name == "nt":
        identity = subprocess.run(["whoami", "/user", "/fo", "csv", "/nh"], capture_output=True, text=True, check=True).stdout.strip()
        import csv
        sid = next(csv.reader([identity]))[1]
        subprocess.run(["icacls", str(path), "/reset"], check=True, capture_output=True)
        subprocess.run(["icacls", str(path), "/inheritance:r", "/grant:r", f"*{sid}:F"], check=True, capture_output=True)


class TransitAdapterTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix="medicuria-kms-transit-test-")
        cls.directory = Path(cls.temp.name)
        cls.jar = builder.build(cls.directory / "build")
        cls.home = builder.jdk_home()

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def test_production_jar_has_real_spi_and_no_synthetic_provider(self):
        with zipfile.ZipFile(self.jar) as archive:
            names = archive.namelist()
            self.assertIn("META-INF/services/org.medicuria.production.ClinicalKmsProvider$Factory", names)
            self.assertIn("org/medicuria/sedm/kms/TransitKmsProvider.class", names)
            self.assertFalse(any("Test" in name or "org/medicuria/production/ClinicalKmsProvider.class" == name for name in names))

    def test_builds_reproducibly_with_fixed_archive_timestamps(self):
        first = builder.build(self.directory / "reproducible-first")
        second = builder.build(self.directory / "reproducible-second")
        self.assertEqual(hashlib.sha256(first.read_bytes()).hexdigest(), hashlib.sha256(second.read_bytes()).hexdigest())
        with zipfile.ZipFile(first) as archive:
            self.assertTrue(all(item.date_time == (2020, 1, 1, 0, 0, 0) for item in archive.infolist()))

    def test_real_mutual_tls_and_negative_protocol_cases(self):
        fixture = self.directory / "https"
        fixture.mkdir()
        (fixture / "password.txt").write_text(secrets.token_urlsafe(24), encoding="utf-8")
        (fixture / "token.txt").write_text(secrets.token_urlsafe(32), encoding="utf-8")
        (fixture / "receipts.txt").write_text("clinical/longitudinal/v1=clinical-key|vault:v1:" + "A" * 64 + "\n", encoding="utf-8")
        keytool = self.home / "bin/keytool"
        options = ["-storepass:file", str(fixture / "password.txt")]
        subprocess.run([str(keytool), "-genkeypair", "-alias", "fixture", "-keyalg", "RSA", "-keysize", "2048", "-validity", "1", "-ext", "SAN=dns:localhost,ip:127.0.0.1", "-dname", "CN=localhost", "-storetype", "PKCS12", "-keystore", str(fixture / "client.p12"), *options], check=True, capture_output=True)
        subprocess.run([str(keytool), "-exportcert", "-rfc", "-alias", "fixture", "-keystore", str(fixture / "client.p12"), "-file", str(fixture / "ca.pem"), *options], check=True, capture_output=True)
        for path in fixture.iterdir(): private(path)
        classes = self.directory / "testclasses"
        classes.mkdir()
        compile_result = subprocess.run([str(self.home / "bin/javac"), "--release", "25", "--add-modules", "jdk.httpserver", "-cp", str(self.directory / "build/classes"), "-d", str(classes), str(HERE / "tests/TransitHttpsTest.java")], capture_output=True, text=True)
        self.assertEqual(0, compile_result.returncode, compile_result.stderr)
        classpath = os.pathsep.join([str(classes), str(self.directory / "build/classes"), str(self.jar)])
        result = subprocess.run([str(self.home / "bin/java"), "--add-modules", "jdk.httpserver", "-cp", classpath, "org.medicuria.sedm.kms.TransitHttpsTest", str(fixture)], capture_output=True, text=True, timeout=45)
        self.assertEqual(0, result.returncode, result.stderr)
        report = json.loads(result.stdout.strip())
        self.assertEqual(11, report["controlledScenarios"])
        self.assertFalse(report["productionAccepted"])
        self.assertNotIn((fixture / "token.txt").read_text(), result.stdout + result.stderr)


if __name__ == "__main__": unittest.main()
