"""Image build helpers are tested on synthetic OCI archives. No Docker is needed."""
import importlib.util
import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest

SPEC = importlib.util.spec_from_file_location("sedm_build_images", Path(__file__).with_name("build_images.py"))
build_images = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(build_images)

DIGEST = "sha256:" + "ab" * 32


def oci_archive(directory, index):
    path = Path(directory) / "image.oci.tar"
    with tarfile.open(path, "w") as archive:
        if index is not None:
            data = json.dumps(index).encode()
            info = tarfile.TarInfo("index.json")
            info.size = len(data)
            archive.addfile(info, io.BytesIO(data))
    return path


def index_with(*manifests):
    return {"schemaVersion": 2, "manifests": [{"mediaType": "application/vnd.oci.image.manifest.v1+json", "digest": d, "size": 1,
                                                  "platform": {"architecture": a, "os": "linux"}} for d, a in manifests]}


class ManifestDigestTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)

    def test_reads_the_single_amd64_manifest_digest(self):
        archive = oci_archive(self.directory.name, index_with((DIGEST, "amd64")))
        self.assertEqual(DIGEST, build_images.manifest_digest(archive))

    def test_refuses_anything_that_is_not_exactly_one_linux_amd64_image(self):
        for index in (None, index_with(), index_with((DIGEST, "arm64")), index_with((DIGEST, "amd64"), ("sha256:" + "cd" * 32, "amd64")),
                      index_with(("sha256:short", "amd64"))):
            with self.subTest(index=index):
                with self.assertRaises(build_images.BuildRejected):
                    build_images.manifest_digest(oci_archive(self.directory.name, index))


class OverlayTest(unittest.TestCase):
    ENTRIES = [{"name": "operations-core", "valuesPath": "services.operations-core", "manifestDigest": DIGEST},
               {"name": "web", "valuesPath": "web", "manifestDigest": DIGEST},
               {"name": "clinical-core", "valuesPath": "clinicalCore", "manifestDigest": DIGEST}]

    def test_nests_every_image_under_its_chart_path_with_a_digest_pinned_reference(self):
        values = build_images.values_overlay(self.ENTRIES, "registry.hospital.local:5000")
        self.assertEqual({"repository": "registry.hospital.local:5000/medicuria/operations-core", "digest": DIGEST},
                         values["services"]["operations-core"]["image"])
        self.assertEqual(DIGEST, values["web"]["image"]["digest"])
        self.assertEqual("registry.hospital.local:5000/medicuria/clinical-core", values["clinicalCore"]["image"]["repository"])

    def test_refuses_unsafe_registries_and_digests(self):
        for registry in ("https://registry", "Registry", "reg istry", "", "registry/", "registry:99999999"):
            with self.subTest(registry=registry), self.assertRaises(build_images.BuildRejected):
                build_images.values_overlay(self.ENTRIES, registry)
        bad = [{"name": "web", "valuesPath": "web", "manifestDigest": "sha256:short"}]
        with self.assertRaises(build_images.BuildRejected):
            build_images.values_overlay(bad, "registry.local")


if __name__ == "__main__":
    unittest.main()
