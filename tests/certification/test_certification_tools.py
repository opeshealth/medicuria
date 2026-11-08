"""Tests for tools/certification (traceability, SBOM, dependency audit). Run: python -m unittest tests.certification.test_certification_tools -v
Negative tests prove the generator FAILS on dishonest registers."""
import copy, importlib.util, json, tempfile, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def mod(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / "tools/certification" / f"{name}.py")
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m


T, S, A = mod("traceability"), mod("sbom"), mod("audit_deps")


class Traceability(unittest.TestCase):
    def test_repo_passes_and_is_deterministic(self):
        d1, e1 = T.build(); d2, e2 = T.build()
        self.assertEqual(e1, [])
        self.assertEqual(json.dumps(d1, sort_keys=True), json.dumps(d2, sort_keys=True))
        self.assertEqual({m["module"] for m in d1["modules"]}, set(T.MODULES))
        self.assertEqual(len(T.MODULES), 20)

    def test_no_row_upgraded_beyond_register(self):
        d, _ = T.build()
        for r in d["rows"]:
            if r["kind"] == "acceptance":
                self.assertEqual(T.ACCEPT_MAP[r["register_status"]], r["status"])
            if r["status"] == "engineering_verified":
                self.assertTrue(r["declared_evidence"], r["id"])

    def _build_with(self, mutate_acc=None, mutate_mega=None):
        orig = T.load
        def fake(p):
            d = orig(p)
            if mutate_acc and p == "registers/acceptance/modules/M01.json": mutate_acc(d)
            if mutate_mega and p == "registers/mega600/M01.json": mutate_mega(d)
            return d
        T.load = fake
        try: return T.build()[1]
        finally: T.load = orig

    def test_fails_verified_without_evidence(self):
        errs = self._build_with(lambda d: d["requirements"][0].update(status="verified", evidence=[]))
        self.assertTrue(any("without" in e and "M01-LIFECYCLE" in e for e in errs), errs)

    def test_fails_verified_with_nonexistent_path(self):
        ev = [{"requirementId": "M01-LIFECYCLE", "commitSha": "a" * 40, "result": "passed", "path": "tests/does_not_exist.py"}]
        errs = self._build_with(lambda d: d["requirements"][0].update(status="verified", evidence=ev))
        self.assertTrue(any("does not exist" in e for e in errs), errs)

    def test_fails_mega600_verified_without_evidence(self):
        errs = self._build_with(mutate_mega=lambda d: d["checkpoints"][0].update(status="verified_new", evidence=[]))
        self.assertTrue(any("M01-01" in e and "without evidence" in e for e in errs), errs)

    def test_fails_unknown_status_and_screen_mismatch_and_accepted_flag(self):
        errs = self._build_with(lambda d: (d["requirements"][0].update(status="done"), d.update(engineeringAccepted=True),
                                            d["canonicalScreenIds"].pop()))
        s = " ".join(errs)
        self.assertIn("unknown status", s); self.assertIn("canonicalScreenIds", s)

    def test_passing_verified_row_is_accepted(self):
        ev = [{"requirementId": "M01-LIFECYCLE", "commitSha": "a" * 40, "result": "passed", "path": "tests/test_m01_registry_contract.py"}]
        errs = self._build_with(lambda d: d["requirements"][0].update(status="verified", evidence=ev))
        self.assertEqual([e for e in errs if "M01-LIFECYCLE" in e], [])


class Sbom(unittest.TestCase):
    def test_npm_and_maven(self):
        n = S.npm_sbom()
        self.assertEqual((n["bomFormat"], n["specVersion"]), ("CycloneDX", "1.5"))
        self.assertGreater(len(n["components"]), 100)
        self.assertTrue(all(c["purl"].startswith("pkg:npm/") and c["version"] for c in n["components"]))
        self.assertEqual(n, S.npm_sbom())
        for svc in ("clinical-core", "operations-core", "referrals-core"):
            m = S.maven_sbom(svc)
            self.assertEqual(m["bomFormat"], "CycloneDX"); self.assertTrue(m["components"])
        cc = {c["name"]: c for c in S.maven_sbom("clinical-core")["components"]}
        self.assertEqual(cc["postgresql"]["scope"], "excluded")  # JDK-only: driver is test scope only

    def test_cli_writes_files(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertEqual(S.main(["--out", d]), 0)
            self.assertTrue((Path(d) / "sbom-npm-workspace.cdx.json").exists())
            self.assertEqual(len(list(Path(d).glob("sbom-maven-*.json"))), len(list((ROOT / "services").glob("*/pom.xml"))))


class Audit(unittest.TestCase):
    def test_runs_and_is_honest_about_coverage(self):
        with tempfile.TemporaryDirectory() as d:
            A.F.clear()
            self.assertEqual(A.main(["--out", d]), 0)
            r = json.loads((Path(d) / "dependency-audit.json").read_text())
            self.assertTrue(any(f["category"] == "vuln-coverage" and "NOT a vulnerability database" in f["message"] for f in r["findings"]))
            A.F.clear()
            self.assertEqual(A.main(["--out", d, "--fail-on", "medium"]), 1)  # known unpinned actions / maven lock findings exist
            A.F.clear()


if __name__ == "__main__":
    unittest.main()
