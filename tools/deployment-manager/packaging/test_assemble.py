"""Packaging contract tests use clearly synthetic ELF-header fixtures, never execute them."""
import importlib.util
import base64
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location("sedm_assemble", Path(__file__).with_name("assemble.py"))
assemble = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(assemble)


class CandidatePackagingTest(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.base = Path(self.temporary.name)
        self.root = self.base / "repository"
        self.root.mkdir()
        self.ui = self.base / "ui"
        (self.ui / "assets").mkdir(parents=True)
        (self.ui / "index.html").write_text("<!doctype html><title>Synthetic test UI</title>")
        (self.ui / "assets/app.js").write_text("'synthetic fixture only';")
        self.binary = self.base / "synthetic-elf-fixture"
        self.binary.write_bytes(b"\x7fELF\x02" + b"\0" * 13 + b"\x3e\x00" + b"synthetic fixture, not executable")
        for directory in ["tools/deployment-manager/schemas", "deploy/production/chart/medicuria", "deploy/profiles",
                          "deploy/provisioning", "deploy/ha", "deploy/recovery", "deploy/monitoring"]:
            path = self.root / directory
            path.mkdir(parents=True)
            (path / "fixture.json").write_text("{}")
        documents = self.root / "docs/deployment-manager/inventory"
        documents.mkdir(parents=True)
        (documents / "baseline.json").write_text('{"baseline":{"commit":"synthetic"}}')
        (documents.parent / "README.md").write_text("Synthetic fixture documentation")
        migrations = self.root / "services/example-core/db/migration"
        migrations.mkdir(parents=True)
        (migrations / "V001__quarantine.sql").write_text("-- source-only, review required")
        subprocess.run(["git", "init", "-q", str(self.root)], check=True)
        subprocess.run(["git", "-C", str(self.root), "add", "."], check=True)
        self.go_info = {"components": [{"type": "library", "name": "synthetic/go-dependency", "version": "v1.0.0"}]}
        self.ui_info = {"components": [{"type": "library", "name": "react", "version": "19.1.2"}], "expected": {"react": "19.3.1"}}

    def package(self, output):
        return assemble.assemble(self.root, self.binary, self.ui, output, "synthetic-test", "0" * 40, True,
                                 self.go_info, self.ui_info)

    def test_signing_smoke_rejects_linked_package_manifest_before_running_tools(self):
        target = self.base / "manifest.json"
        target.write_text("{}", encoding="utf-8")
        link = self.base / "alias.json"
        try:
            link.symlink_to(target)
        except OSError as error:
            if getattr(error, "winerror", None) == 1314:
                self.skipTest("Windows account lacks symbolic link privilege")
            raise
        result = subprocess.run([
            sys.executable, str(Path(__file__).with_name("signed_candidate_smoke.py")),
            "--execute-synthetic-signing", "--go", str(self.binary), "--cli", str(self.binary),
            "--binary", str(self.binary), "--ui-dist", str(self.ui),
            "--os-packages", str(self.base), "--os-package-manifest", str(link),
        ], capture_output=True, text=True, check=False)
        self.assertEqual(result.returncode, 2)
        self.assertIn("package_manifest_path_invalid", result.stderr)

    def test_checksums_and_manifest_bind_actual_copied_files(self):
        output = self.base / "candidate"
        status = self.package(output)
        manifest = json.loads((output / assemble.MANIFEST_NAME).read_text())
        for artifact in manifest["artifacts"]:
            file = output / "payload" / artifact["path"]
            self.assertEqual(artifact["sha256"], assemble.sha256(file))
            self.assertEqual(artifact["size"], file.stat().st_size)
        checksums = (output / assemble.CHECKSUM_NAME).read_text().splitlines()
        for line in checksums:
            digest, relative = line.split("  ", 1)
            self.assertEqual(digest, assemble.sha256(output / relative))
        self.assertFalse(status["productionAuthorized"])
        self.assertFalse(status["signed"])
        self.assertFalse((output / "medicuria-offline-bundle-signature").exists())

    def test_identical_inputs_produce_identical_manifest_and_checksums(self):
        first, second = self.base / "first", self.base / "second"
        self.package(first)
        self.package(second)
        self.assertEqual((first / assemble.MANIFEST_NAME).read_bytes(), (second / assemble.MANIFEST_NAME).read_bytes())
        self.assertEqual((first / assemble.CHECKSUM_NAME).read_bytes(), (second / assemble.CHECKSUM_NAME).read_bytes())

    def test_quarantined_source_is_preserved_and_candidate_stays_unqualified(self):
        output = self.base / "candidate"
        status = self.package(output)
        self.assertTrue((output / "payload/services/example-core/db/migration/V001__quarantine.sql").exists())
        self.assertEqual(1, status["migrationSourceIncluded"])
        self.assertFalse(status["offlineInstallationDemonstrated"])
        self.assertEqual("19.1.2", status["uiDependencyVersionMismatches"][0]["actual"])

    def offline_inputs(self):
        directory = self.base / "site-packages"
        directory.mkdir()
        manifest = {"apiVersion": "deployment.medicuria.io/packages/v1", "packages": []}
        for name in ("fixture-base", "fixture-agent"):
            filename = name + "_1.0_all.deb"
            data = name.encode("ascii")
            (directory / filename).write_bytes(data)
            manifest["packages"].append({"name": name, "version": "1.0", "file": filename,
                                         "sha256": hashlib.sha256(data).hexdigest()})
        path = self.base / "approved-packages.json"
        path.write_text(json.dumps(manifest, indent=4), encoding="utf-8")
        return directory, path

    def package_with_os_inputs(self, directory, manifest):
        output = self.base / "candidate"
        status = assemble.assemble(self.root, self.binary, self.ui, output, "synthetic", "0" * 40,
                                   False, self.go_info, self.ui_info,
                                   os_packages=directory, os_package_manifest=manifest)
        return output / "payload", status

    def test_only_declared_packages_are_included_with_original_manifest_and_hashes(self):
        directory, manifest = self.offline_inputs()
        (directory / "unlisted_1.0_all.deb").write_bytes(b"excluded fixture")
        payload, status = self.package_with_os_inputs(directory, manifest)
        staged = payload / "offline/os-packages"
        self.assertEqual(manifest.read_bytes(), (staged / "manifest.json").read_bytes())
        expected = json.loads(manifest.read_bytes())["packages"]
        self.assertEqual({"manifest.json", *(item["file"] for item in expected)}, {p.name for p in staged.iterdir()})
        sbom = json.loads((payload / assemble.SBOM_NAME).read_bytes())
        components = {c["name"]: c for c in sbom["components"] if c.get("group") == "deb"}
        for item in expected:
            self.assertEqual(item["sha256"], assemble.sha256(staged / item["file"]))
            self.assertEqual([{"alg": "SHA-256", "content": item["sha256"]}], components[item["name"]]["hashes"])
        self.assertEqual(assemble.sha256(manifest), status["offlineOsPackageSet"]["manifestSha256"])
        self.assertEqual(2, status["offlineOsPackageSet"]["packageCount"])
        self.assertFalse(status["productionAuthorized"])
        self.assertFalse(status["offlineInstallationDemonstrated"])

    def test_package_change_during_staging_aborts_the_whole_candidate(self):
        directory, manifest = self.offline_inputs()
        copy = assemble.copy_file

        def copy_changed(source, destination, **options):
            copy(source, destination, **options)
            if destination.suffix == ".deb":
                destination.write_bytes(b"changed fixture")

        with patch.object(assemble, "copy_file", side_effect=copy_changed):
            with self.assertRaisesRegex(assemble.Rejected, "package_integrity_failed"):
                self.package_with_os_inputs(directory, manifest)
        self.assertFalse((self.base / "candidate").exists())

    def test_incomplete_inputs_and_ambiguous_manifest_refuse_publication(self):
        directory, manifest = self.offline_inputs()
        for source, path in ((None, manifest), (directory, None)):
            with self.assertRaisesRegex(assemble.Rejected, "supply both"):
                self.package_with_os_inputs(source, path)
        text = manifest.read_text(encoding="utf-8").replace('"version": "1.0"', '"version":"2.0","version":"1.0"')
        manifest.write_text(text, encoding="utf-8")
        with self.assertRaisesRegex(assemble.Rejected, "duplicate_manifest_field"):
            self.package_with_os_inputs(directory, manifest)
        self.assertFalse((self.base / "candidate").exists())

    def test_output_is_never_overwritten(self):
        output = self.base / "candidate"
        output.mkdir()
        (output / "preserve.txt").write_text("preserve")
        with self.assertRaises(assemble.Rejected):
            self.package(output)
        self.assertEqual("preserve", (output / "preserve.txt").read_text())

    def test_non_linux_binary_and_unexpected_ui_files_are_refused(self):
        self.binary.write_bytes(b"not an ELF binary")
        with self.assertRaises(assemble.Rejected):
            self.package(self.base / "invalid-binary")
        self.binary.write_bytes(b"\x7fELF\x02" + b"\0" * 13 + b"\x3e\x00")
        (self.ui / "private.env").write_text("synthetic forbidden file")
        with self.assertRaises(assemble.Rejected):
            self.package(self.base / "invalid-ui")

    def test_font_licence_and_source_records_ship_with_the_fonts_only(self):
        fonts = self.ui / "assets/fonts/inter"
        fonts.mkdir(parents=True)
        (fonts / "LICENSE.txt").write_text("synthetic licence text")
        (fonts / "source.json").write_text("{}")
        (fonts / "Inter.woff2").write_bytes(b"synthetic font bytes")
        self.package(self.base / "with-fonts")
        shipped = {path.name for path in (self.base / "with-fonts/payload/apps/deployment-manager/dist/assets/fonts/inter").iterdir()}
        self.assertEqual({"LICENSE.txt", "source.json", "Inter.woff2"}, shipped)
        (self.ui / "assets/secrets.json").write_text("{}")
        with self.assertRaises(assemble.Rejected):
            self.package(self.base / "stray-json")
        (self.ui / "assets/secrets.json").unlink()
        (fonts / "notes.txt").write_text("not a licence record")
        with self.assertRaises(assemble.Rejected):
            self.package(self.base / "stray-txt")

    def make_images(self, mutate=None):
        (self.root / "deploy/production/images").mkdir(parents=True)
        (self.root / "deploy/production/images/images.json").write_text("{}")
        directory = self.base / "images"
        directory.mkdir()
        entries = []
        for name in ("web", "operations-core"):
            archive = directory / f"{name}.oci.tar"
            digest = "sha256:" + hashlib.sha256(name.encode()).hexdigest()
            index = {"schemaVersion": 2, "manifests": [{"mediaType": "application/vnd.oci.image.manifest.v1+json", "digest": digest, "size": 1,
                                                          "platform": {"architecture": "amd64", "os": "linux"}}]}
            import io
            import tarfile
            data = json.dumps(index).encode()
            with tarfile.open(archive, "w") as tar:
                info = tarfile.TarInfo("index.json")
                info.size = len(data)
                tar.addfile(info, io.BytesIO(data))
            entries.append({"name": name, "valuesPath": name, "dockerfile": "x", "archive": archive.name, "size": archive.stat().st_size,
                            "sha256": hashlib.sha256(archive.read_bytes()).hexdigest(), "manifestDigest": digest})
        (directory / "images.lock.json").write_text(json.dumps({"apiVersion": "deployment.medicuria.io/images-lock-v1", "sourceCommit": "0" * 40, "images": entries}))
        (directory / "values.images.json").write_text("{}")
        if mutate:
            mutate(directory, entries)
        return directory

    def package_with_images(self, output, directory):
        return assemble.assemble(self.root, self.binary, self.ui, output, "synthetic-test", "0" * 40, True,
                                 self.go_info, self.ui_info, images=directory)

    def test_verified_image_archives_are_packaged_with_sbom_entries(self):
        directory = self.make_images()
        self.package_with_images(self.base / "with-images", directory)
        shipped = {path.name for path in (self.base / "with-images/payload/offline/images").iterdir()}
        self.assertEqual({"web.oci.tar", "operations-core.oci.tar", "images.lock.json", "values.images.json"}, shipped)
        sbom = json.loads((self.base / "with-images/payload/medicuria-software-bill-of-materials.json").read_text())
        containers = {item["name"] for item in sbom["components"] if item["type"] == "container"}
        self.assertEqual({"web", "operations-core"}, containers)
        status = json.loads((self.base / "with-images/payload/RELEASE_STATUS.json").read_text())
        self.assertEqual(2, status["offlineImageSet"]["imageCount"])

    def test_tampered_extra_or_foreign_images_are_refused(self):
        def tamper(directory, entries):
            (directory / "web.oci.tar").write_bytes(b"changed")
        def extra(directory, entries):
            (directory / "stray.txt").write_text("not listed")
        def foreign_commit(directory, entries):
            lock = json.loads((directory / "images.lock.json").read_text())
            lock["sourceCommit"] = "1" * 40
            (directory / "images.lock.json").write_text(json.dumps(lock))
        def wrong_digest(directory, entries):
            lock = json.loads((directory / "images.lock.json").read_text())
            lock["images"][0]["manifestDigest"] = "sha256:" + "f" * 64
            (directory / "images.lock.json").write_text(json.dumps(lock))
        def unsafe_name(directory, entries):
            lock = json.loads((directory / "images.lock.json").read_text())
            lock["images"][0]["archive"] = "../escape.oci.tar"
            (directory / "images.lock.json").write_text(json.dumps(lock))
        for index, mutation in enumerate((tamper, extra, foreign_commit, wrong_digest, unsafe_name)):
            with self.subTest(mutation=mutation.__name__):
                self.setUp()
                directory = self.make_images(mutation)
                with self.assertRaises(assemble.Rejected):
                    self.package_with_images(self.base / f"bad-{index}", directory)

    def test_output_inside_release_input_is_refused(self):
        with self.assertRaises(assemble.Rejected):
            self.package(self.root / "deploy/provisioning/candidate")

    def stub_signer(self, candidate, bundle, *, tamper=False):
        def invoke(arguments, cwd):
            self.assertEqual("offline", arguments[1])
            self.assertEqual(str(bundle), arguments[arguments.index("--bundle") + 1])
            self.assertEqual(candidate, cwd)
            # This is deliberately a stub, not an actual encoded/signed archive.
            bundle.write_bytes(b"\x28\xb5\x2f\xfdsynthetic-sidecar-fixture")
            manifest = json.loads((candidate / assemble.MANIFEST_NAME).read_text())
            if tamper:
                manifest["artifacts"][0]["sha256"] = "0" * 64
            Path(str(bundle) + ".manifest.json").write_bytes(assemble.canonical(manifest))
            Path(str(bundle) + ".signature").write_bytes(base64.b64encode(bytes(64)))
            return ""
        return invoke

    def test_zstandard_signing_uses_public_sidecars_without_python_decompression(self):
        candidate = self.base / "candidate"
        self.package(candidate)
        key = self.base / "synthetic-test-key"
        key.write_text("synthetic stub signer input, not a real private key")
        bundle = self.base / "medicuria-offline-bundle.tar.zst"
        with patch.object(assemble, "invoke", side_effect=self.stub_signer(candidate, bundle)):
            assemble.sign_candidate(Path("synthetic-signer"), candidate, key, bundle, "synthetic-test")
        self.assertEqual(Path(str(bundle) + ".manifest.json").read_bytes(), (candidate / assemble.MANIFEST_NAME).read_bytes())
        self.assertEqual(Path(str(bundle) + ".signature").read_bytes(), (candidate / "medicuria-offline-bundle-signature").read_bytes())
        self.assertFalse(json.loads((candidate / "SIGNING_STATUS.json").read_text())["productionAuthorized"])
        for line in (candidate / assemble.CHECKSUM_NAME).read_text().splitlines():
            digest, relative = line.split("  ", 1)
            self.assertEqual(digest, assemble.sha256(candidate / relative))

    def test_sidecar_tampering_is_refused(self):
        candidate = self.base / "candidate"
        self.package(candidate)
        key = self.base / "synthetic-test-key"
        key.write_text("synthetic stub key")
        bundle = self.base / "tampered.tar.zst"
        with patch.object(assemble, "invoke", side_effect=self.stub_signer(candidate, bundle, tamper=True)):
            with self.assertRaises(assemble.Rejected):
                assemble.sign_candidate(Path("synthetic-signer"), candidate, key, bundle, "synthetic-test")
        self.assertFalse((candidate / "SIGNING_STATUS.json").exists())

    def test_signing_key_inside_candidate_is_never_sent_to_signer(self):
        candidate = self.base / "candidate"
        self.package(candidate)
        key = candidate / "never-package-this-private-key"
        key.write_text("synthetic fixture only")
        with patch.object(assemble, "invoke") as invoke:
            with self.assertRaises(assemble.Rejected):
                assemble.sign_candidate(Path("synthetic-signer"), candidate, key, self.base / "bundle.tar.zst", "synthetic-test")
        invoke.assert_not_called()


if __name__ == "__main__":
    unittest.main()
