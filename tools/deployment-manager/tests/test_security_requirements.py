"""Real Java SPI probe tests using generated synthetic providers, never live KMS evidence."""
from __future__ import annotations

import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[3]
SECURITY = ROOT / "docs/deployment-manager/security"


class KmsProbeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        suffix = ".exe" if os.name == "nt" else ""
        homes = [os.environ.get("SEDM_JAVA_HOME"), os.environ.get("JAVA_HOME"),
                 "C:/medicuria/tools/jdk/jdk-25.0.5+8"]
        candidates = [Path(home) / "bin" for home in homes if home]
        if shutil.which("javac"):
            candidates.append(Path(shutil.which("javac")).parent)
        cls.javac = cls.java = None
        for directory in candidates:
            compiler = directory / ("javac" + suffix)
            runtime = directory / ("java" + suffix)
            if not compiler.is_file() or not runtime.is_file():
                continue
            version = subprocess.run([str(compiler), "-version"], capture_output=True,
                                     text=True, timeout=10)
            match = re.search(r"javac (\d+)", version.stdout + version.stderr)
            if version.returncode == 0 and match and int(match.group(1)) >= 25:
                cls.javac, cls.java = str(compiler), str(runtime)
                break
        if not cls.javac:
            raise unittest.SkipTest("Java 25 compiler and runtime are required for the real SPI probe tests")
        cls.temporary = tempfile.TemporaryDirectory(prefix="sedm-kms-spi-")
        cls.directory = Path(cls.temporary.name)
        fixture = cls.directory / "SyntheticFactory.java"
        fixture.write_text('''
package fixture;
import java.security.SecureRandom;
import java.util.Map;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.medicuria.production.ClinicalKmsProvider;
public final class SyntheticFactory implements ClinicalKmsProvider.Factory {
 public String name() { return "fixture"; }
 public ClinicalKmsProvider create(Map<String,String> environment) {
  String mode = environment.getOrDefault("SEDM_TEST_KMS_MODE", "valid");
  System.out.println("synthetic-provider-sensitive-output");
  System.err.println("synthetic-provider-sensitive-error");
  return new ClinicalKmsProvider() {
   public boolean productionGrade() { return !mode.equals("nonprod"); }
   public SecretKey resolve(String keyId) {
    if(mode.equals("denied")) throw new SecurityException("synthetic-key-denial-detail");
    if(mode.equals("null")) return null;
    byte[] generated = new byte[mode.equals("short") ? 16 : 32];
    new SecureRandom().nextBytes(generated);
    return new SecretKeySpec(generated, "AES");
   }
  };
 }
}
''', encoding="utf-8")
        completed = subprocess.run([
            cls.javac, "--release", "25", "-d", str(cls.directory),
            str(ROOT / "services/clinical-core/src/main/java/org/medicuria/production/ClinicalKmsProvider.java"),
            str(SECURITY / "ProviderConformanceProbe.java"), str(fixture),
        ], capture_output=True, text=True, timeout=45)
        if completed.returncode:
            raise RuntimeError(f"Java probe compilation failed\n{completed.stderr}")
        services = cls.directory / "META-INF/services"
        services.mkdir(parents=True)
        (services / "org.medicuria.production.ClinicalKmsProvider$Factory").write_text(
            "fixture.SyntheticFactory\n", encoding="utf-8")

    @classmethod
    def tearDownClass(cls):
        cls.temporary.cleanup()

    def probe(self, mode="valid", provider="fixture", key="synthetic-active-key"):
        environment = dict(os.environ, SEDM_TEST_KMS_MODE=mode)
        result = subprocess.run([
            self.java, "-cp", str(self.directory),
            "org.medicuria.sedm.security.ProviderConformanceProbe", provider, key,
        ], env=environment, capture_output=True, text=True, timeout=25)
        self.assertEqual(result.stderr, "")
        self.assertNotIn("synthetic-provider-sensitive", result.stdout)
        self.assertNotIn("synthetic-key-denial-detail", result.stdout)
        return result.returncode, json.loads(result.stdout)

    def test_compatible_spi_resolution_keeps_independent_acceptance_false(self):
        code, result = self.probe()
        self.assertEqual(code, 0)
        self.assertTrue(result["keyResolutionVerified"])
        self.assertFalse(result["productionAccepted"])

    def test_nonproduction_provider_is_denied(self):
        code, result = self.probe("nonprod")
        self.assertEqual(code, 78)
        self.assertEqual(result["code"], "provider_not_managed_custody")

    def test_unknown_provider_and_invalid_key_input_are_denied(self):
        for provider, key, expected in [
            ("absent", "synthetic-active-key", "provider_unavailable"),
            ("fixture", "../../private key", "invalid_probe_input"),
        ]:
            with self.subTest(provider=provider, key=key):
                code, result = self.probe(provider=provider, key=key)
                self.assertEqual(code, 78)
                self.assertEqual(result["code"], expected)

    def test_provider_denial_and_malformed_key_fail_closed(self):
        for mode, expected in [("denied", "provider_resolution_denied"),
                               ("null", "key_contract_invalid"),
                               ("short", "key_contract_invalid")]:
            with self.subTest(mode=mode):
                code, result = self.probe(mode)
                self.assertEqual(code, 78)
                self.assertEqual(result["code"], expected)
                self.assertFalse(result["keyResolutionVerified"])

    def test_security_matrix_preserves_live_gates(self):
        matrix = json.loads((SECURITY / "acceptance.json").read_text(encoding="utf-8"))
        self.assertFalse(matrix["productionAccepted"])
        self.assertEqual(matrix["clinicalRelease"], "DENIED")
        self.assertGreaterEqual(len(matrix["requirements"]), 12)
        for requirement in matrix["requirements"]:
            self.assertIn(requirement["status"], {"source_inspected", "partial", "external_integration_pending"})
            self.assertTrue(requirement["requiredEvidence"])


if __name__ == "__main__":
    unittest.main()
