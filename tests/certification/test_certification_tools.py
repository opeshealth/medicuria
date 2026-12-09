"""Tests for tools/certification (traceability, SBOM, dependency audit). Run: python -m unittest tests.certification.test_certification_tools -v
Negative tests prove the generator FAILS on dishonest registers."""
import copy, importlib.util, json, tempfile, unittest
from unittest import mock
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
            if mutate_acc and p == "registers/acceptance/modules/patient-registration.json": mutate_acc(d)
            if mutate_mega and p == "registers/mega600/patient-registration.json": mutate_mega(d)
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
        self.assertEqual(cc["postgresql"]["scope"], "required")  # the production composition root loads the driver at runtime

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
            with mock.patch.object(A, "workflow_checks", lambda: A.add("medium", "actions-pin", "fixture", "injected finding")):
                self.assertEqual(A.main(["--out", d, "--fail-on", "medium"]), 1)  # a medium finding must fail the medium threshold
            A.F.clear()


class AuditExceptions(unittest.TestCase):
    EXC = [{"package": "image-size", "advisories": ["GHSA-aaaa"], "reason": "r", "owner": "o", "expires": "2026-12-08"}]

    def run_audit(self, vulns, exceptions, today="2026-11-09"):
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "a.json"
            f.write_text(json.dumps({"vulnerabilities": vulns}))
            A.F.clear()
            A.ingest_npm_audit(str(f), exceptions, today)
            res = [(x["severity"], x["category"]) for x in A.F if x["category"].startswith("npm-audit")]
            A.F.clear()
            return res

    def vuln(self, name, ids, sev="high"):
        return {name: {"severity": sev, "range": "1", "fixAvailable": False, "isDirect": False,
                       "via": [{"url": "https://github.com/advisories/" + i} for i in ids]}}

    def test_non_excepted_high_stays_high(self):
        self.assertIn(("high", "npm-audit"), self.run_audit(self.vuln("other-pkg", ["GHSA-aaaa"]), self.EXC))

    def test_excepted_high_keeps_real_severity_with_record(self):
        self.assertEqual(self.run_audit(self.vuln("image-size", ["GHSA-aaaa"]), self.EXC), [("high", "npm-audit-excepted")])

    def gate(self, report, *extra):
        """Full main() over a report: exit code and the written counts."""
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "a.json"
            f.write_text(report if isinstance(report, str) else json.dumps(report))
            x = Path(d) / "x.json"
            x.write_text(json.dumps({"exceptions": self.EXC}))
            A.F.clear()
            quiet = {n: (lambda *a: None) for n in ("npm_checks", "maven_checks", "workflow_checks", "advisory_checks")}
            with mock.patch.multiple(A, **quiet):
                rc = A.main(["--out", d, "--npm-audit-json", str(f), "--exceptions", str(x), "--today", "2026-11-09", "--fail-on", "high", *extra])
            written = json.loads((Path(d) / "dependency-audit.json").read_text())
            A.F.clear()
            return rc, written

    def test_gate_counts_excepted_high_but_passes(self):
        rc, written = self.gate({"vulnerabilities": self.vuln("image-size", ["GHSA-aaaa"])})
        self.assertEqual(rc, 0)
        self.assertEqual((written["counts"]["high"], written["gating_counts"]["high"], written["excepted_counts"]["high"]), (1, 0, 1))

    def test_gate_fails_on_any_other_high_beside_the_exception(self):
        rc, written = self.gate({"vulnerabilities": {**self.vuln("image-size", ["GHSA-aaaa"]), **self.vuln("other-pkg", ["GHSA-bbbb"])}})
        self.assertEqual(rc, 1)
        self.assertEqual((written["counts"]["high"], written["gating_counts"]["high"]), (2, 1))

    def test_exception_does_not_cover_a_critical(self):
        exc = [dict(self.EXC[0], severity="high")]
        self.assertEqual(self.run_audit(self.vuln("image-size", ["GHSA-aaaa"], sev="critical"), exc), [("critical", "npm-audit")])

    def test_exception_does_not_cover_a_package_with_no_named_advisory(self):
        vulns = {"image-size": {"severity": "high", "range": "1", "via": ["metro"]}}
        self.assertEqual(self.run_audit(vulns, self.EXC), [("high", "npm-audit")])

    def test_unusable_reports_fail_closed(self):
        for report in ('not json', {"error": {"code": "ENOAUDIT"}}, {"advisories": {}}):
            self.assertEqual(self.gate(report)[0], 1, report)

    def test_missing_report_fails_closed(self):
        A.F.clear()
        A.ingest_npm_audit("does-not-exist.json", [], "2026-11-09")
        self.assertEqual([(x["severity"], x["category"]) for x in A.F], [("high", "npm-audit-unavailable")])
        A.F.clear()

    def test_metadata_mismatch_fails_closed(self):
        report = {"vulnerabilities": self.vuln("other-pkg", ["GHSA-bbbb"], sev="low"), "metadata": {"vulnerabilities": {"low": 1, "high": 1}}}
        self.assertEqual(self.gate(report)[0], 1)

    def test_expired_exception_fails_again(self):
        self.assertEqual(self.run_audit(self.vuln("image-size", ["GHSA-aaaa"]), self.EXC, today="2026-12-09"), [("high", "npm-audit")])

    def test_new_advisory_on_excepted_package_fails(self):
        self.assertEqual(self.run_audit(self.vuln("image-size", ["GHSA-aaaa", "GHSA-new"]), self.EXC), [("high", "npm-audit")])

    def test_exception_without_owner_or_reason_ignored(self):
        bad = [dict(self.EXC[0], owner="")]
        self.assertEqual(self.run_audit(self.vuln("image-size", ["GHSA-aaaa"]), bad), [("high", "npm-audit")])


if __name__ == "__main__":
    unittest.main()
