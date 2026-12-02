import hashlib
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("packages", ROOT / "validate_local_packages.py")
packages = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(packages)


class LocalPackageVerificationTest(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.directory = Path(self.temporary.name)
        self.data = b"synthetic package content used only to test integrity"
        (self.directory / "chrony_1_amd64.deb").write_bytes(self.data)
        self.package = {
            "name": "chrony",
            "version": "1:1.0-1",
            "file": "chrony_1_amd64.deb",
            "sha256": hashlib.sha256(self.data).hexdigest(),
        }
        self.manifest = {"apiVersion": "deployment.medicuria.io/packages/v1", "packages": [self.package]}

    def test_offline_integrity_never_asserts_signature_or_execution_approval(self):
        result = packages.validate(self.directory, self.manifest)
        self.assertEqual("CONTENT_INTEGRITY_VERIFIED", result["status"])
        self.assertFalse(result["signatureVerified"])
        self.assertFalse(result["hostChangesAuthorized"])

    def test_tampered_package_is_refused(self):
        (self.directory / self.package["file"]).write_bytes(b"tampered")
        with self.assertRaisesRegex(packages.ManifestError, "integrity_failed"):
            packages.validate(self.directory, self.manifest)

    def test_parent_traversal_and_shell_metacharacters_are_refused(self):
        for filename in ["../chrony.deb", "a;touch x.deb", "/tmp/package.deb", "a\\b.deb"]:
            with self.subTest(filename=filename):
                self.package["file"] = filename
                with self.assertRaisesRegex(packages.ManifestError, "file_invalid"):
                    packages.validate(self.directory, self.manifest)

    def test_duplicate_name_and_file_are_refused(self):
        self.manifest["packages"].append(dict(self.package))
        with self.assertRaisesRegex(packages.ManifestError, "duplicate_package"):
            packages.validate(self.directory, self.manifest)

    def test_unknown_fields_and_placeholder_digests_are_refused(self):
        self.package["sha256"] = "0" * 64
        with self.assertRaisesRegex(packages.ManifestError, "placeholder_digest"):
            packages.validate(self.directory, self.manifest)
        self.manifest["password"] = "unused-synthetic-value"
        with self.assertRaisesRegex(packages.ManifestError, "fields_invalid"):
            packages.validate(self.directory, self.manifest)

    def test_missing_package_and_wrong_version_type_are_refused(self):
        self.package["file"] = "missing.deb"
        with self.assertRaisesRegex(packages.ManifestError, "path_invalid"):
            packages.validate(self.directory, self.manifest)
        self.package["version"] = 1
        with self.assertRaisesRegex(packages.ManifestError, "version_invalid"):
            packages.validate(self.directory, self.manifest)

    def test_every_profile_records_capacity_and_availability_limitations(self):
        profiles = json.loads((ROOT.parent / "profiles/profiles.json").read_text())["profiles"]
        self.assertEqual(5, len(profiles))
        for profile in profiles.values():
            self.assertTrue(profile["independentBackupRequired"])
            self.assertGreater(len(profile["availabilityLimitation"]), 30)
        self.assertEqual(3, profiles["enterprise-ha"]["minimumCoordinationNodes"])
        self.assertTrue(profiles["enterprise-ha"]["independentCoordinatorRequired"])


if __name__ == "__main__":
    unittest.main()
