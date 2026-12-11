"""Self-tests for four acceptance-validator holes (gap register item 44, batch 3).

a. refresh_acceptance_status.build() stopped at the first module error, so platform and shared-screen
   requirements were never scored and their errors never shown.
b. check_acceptance_pr_updates.check(): a source path that names a module needs that module's matrix.
c. coverageComplete counts only when it is the JSON value true (never "yes", 1 or any other truthy value).
d. evidence attached to an unverified, blocked or not_applicable requirement is held to the same form rules.

Every test works on a throw-away copy of the registers; nothing in the repository is changed and nothing
here is evidence about any module. No network. Run: python tests/test_batch3_ci_validator_holes.py
"""
import importlib.util
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location("acceptance_validator_helpers", ROOT / "tests/test_acceptance_validators.py")
helpers = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(helpers)
sandbox, tool, edit, evidence = helpers.sandbox, helpers.tool, helpers.edit, helpers.evidence

M01_LEDGER = "registers/acceptance/modules/patient-registration.json"
M01_MATRIX = M01_LEDGER
M19_MATRIX = "registers/acceptance/modules/billing-and-cashier.json"
PLATFORM = "registers/acceptance/platform.json"
SHARED = "registers/acceptance/shared-screens.json"


def break_first(d):
    d["requirements"][0].update({"status": "verified", "evidence": []})


class RefreshScoresPlatformAndSharedBeforeFailing(unittest.TestCase):
    def test_module_platform_and_shared_errors_are_all_reported_together(self):
        with sandbox() as root:
            ids = {}
            for path in (M01_LEDGER, PLATFORM, SHARED):
                edit(root, path, break_first)
                ids[path] = json.loads((root / path).read_text(encoding="utf-8"))["requirements"][0]["id"]
            with self.assertRaises(ValueError) as raised:
                tool(root, "refresh_acceptance_status").build()
            message = str(raised.exception)
            self.assertIn(f"M01:{ids[M01_LEDGER]}: verified without evidence", message)
            self.assertIn(f"PLATFORM:{ids[PLATFORM]}: verified without evidence", message)
            self.assertIn(f"SHARED:{ids[SHARED]}: verified without evidence", message)

    def test_a_module_error_alone_still_fails_the_refresh(self):
        with sandbox() as root:
            edit(root, M01_LEDGER, break_first)
            with self.assertRaises(ValueError):
                tool(root, "refresh_acceptance_status").build()

    def test_the_registers_as_they_stand_still_refresh(self):
        with sandbox() as root:
            status = tool(root, "refresh_acceptance_status").build()
            self.assertEqual(len(status["modules"]), 40)
            self.assertIn("platformRequirements", status)
            self.assertIn("sharedScreenRequirements", status)


class PrCheckNeedsTheMatrixOfTheNamedModule(unittest.TestCase):
    def errors(self, paths, **kw):
        with sandbox() as root:
            return tool(root, "check_acceptance_pr_updates").check(paths, **kw)

    def test_another_modules_matrix_does_not_account_for_a_path_that_names_m19(self):
        errors = self.errors(["services/operations-core/src/main/java/org/medicuria/ops/m19/Billing.java", M01_MATRIX])
        self.assertTrue(any("names M19" in e and M19_MATRIX in e for e in errors), errors)

    def test_each_named_module_needs_its_own_matrix(self):
        errors = self.errors(["services/operations-core/src/main/java/org/medicuria/ops/m19/Billing.java",
                              "contracts/openapi/medicuria-m20-insurance-v1.json", M19_MATRIX])
        self.assertFalse(any("names M19" in e for e in errors), errors)
        self.assertTrue(any("names M20" in e for e in errors), errors)

    def test_the_named_modules_matrix_must_really_change(self):
        errors = self.errors(["services/x/m19/A.java", M19_MATRIX, M01_MATRIX], unchanged=[M19_MATRIX])
        self.assertTrue(any("names M19" in e for e in errors), errors)

    def test_the_right_matrix_passes_and_a_longer_number_is_not_the_module(self):
        self.assertEqual(self.errors(["services/x/m19/A.java", M19_MATRIX]), [])
        self.assertEqual(self.errors(["services/x/m190/A.java", "services/x/form19/B.java", M01_MATRIX]), [])


class CoverageCompleteCountsOnlyWhenItIsTrue(unittest.TestCase):
    TRUTHY_BUT_NOT_TRUE = ("yes", "true", 1, [True], {"complete": True})

    def test_the_validator_rejects_and_never_reports_a_truthy_value_as_complete(self):
        for value in self.TRUTHY_BUT_NOT_TRUE:
            with self.subTest(value=value), sandbox() as root:
                edit(root, M01_LEDGER, lambda d: d.update({"coverageComplete": value}))
                errors, report = tool(root, "verify_module_acceptance").audit()
                self.assertIn("M01: coverageComplete must be true or false", errors)
                self.assertIs(next(x for x in report if x["id"] == "M01")["coverageComplete"], False)

    def test_refresh_refuses_a_truthy_value_instead_of_counting_a_completed_audit(self):
        for value in self.TRUTHY_BUT_NOT_TRUE:
            with self.subTest(value=value), sandbox() as root:
                edit(root, M01_LEDGER, lambda d: d.update({"coverageComplete": value}))
                with self.assertRaises(ValueError) as raised:
                    tool(root, "refresh_acceptance_status").build()
                self.assertIn("M01: coverageComplete must be true or false", str(raised.exception))

    def test_refresh_refuses_true_without_a_review_record(self):
        with sandbox() as root:
            edit(root, M01_LEDGER, lambda d: d.update({"coverageComplete": True}))
            with self.assertRaises(ValueError) as raised:
                tool(root, "refresh_acceptance_status").build()
            self.assertIn("M01: coverageComplete without full specification review", str(raised.exception))

    def test_true_without_a_review_is_still_an_error_in_the_validator(self):
        with sandbox() as root:
            vma = tool(root, "verify_module_acceptance")
            self.assertTrue(vma.coverage_errors({"coverageComplete": True}, "T"))
            self.assertEqual(vma.coverage_errors({"coverageComplete": False}, "T"), [])


class EvidenceOnAnUnverifiedItemIsValidated(unittest.TestCase):
    def item_errors(self, root, item):
        errors = []
        counted = tool(root, "verify_module_acceptance").validate_item(item, set(), errors, "T")
        return counted, errors

    def test_malformed_evidence_is_an_error_whatever_the_state(self):
        states = (("unverified", {}), ("blocked", {"blocker": "b", "owner": "o", "nextAction": "n"}),
                  ("not_applicable", {"reviewer": "r", "rationale": "why"}))
        bad_entries = (evidence("OTHER"), evidence("X", commitSha="abc123"), evidence("X", artifactUrl="http://plain"),
                       evidence("X", command=" "), {"requirementId": "X"}, "passed")
        with sandbox() as root:
            for state, extra in states:
                for bad in bad_entries:
                    with self.subTest(state=state, bad=bad):
                        counted, errors = self.item_errors(root, {"id": "X", "status": state, "evidence": [bad], **extra})
                        self.assertTrue(errors)
                        self.assertFalse(counted)

    def test_well_formed_evidence_never_makes_an_unverified_item_count(self):
        with sandbox() as root:
            counted, errors = self.item_errors(root, {"id": "X", "status": "unverified", "evidence": [evidence("X")]})
            self.assertEqual(errors, [])
            self.assertFalse(counted)

    def test_the_whole_audit_fails_on_bad_evidence_under_an_unverified_requirement(self):
        with sandbox() as root:
            def change(d):
                item = next(r for r in d["requirements"] if r["status"] == "unverified")
                item["evidence"] = [evidence(item["id"], commitSha="not-a-sha")]
                change.rid = item["id"]
            edit(root, M01_LEDGER, change)
            errors, _ = tool(root, "verify_module_acceptance").audit()
            self.assertIn(f"M01:{change.rid}: invalid referenced evidence", errors)
            result = helpers.run(root, "verify_module_acceptance.py")
            self.assertNotEqual(result.returncode, 0)

    def test_every_evidence_entry_recorded_today_under_a_non_verified_item_passes_the_form_rules(self):
        modules = json.loads((ROOT / "registers/canonical-modules.json").read_text(encoding="utf-8"))["module_register"]
        files = [f"registers/acceptance/modules/{m['fileStem']}.json" for m in modules] + [PLATFORM, SHARED]
        with sandbox() as root:
            vma = tool(root, "verify_module_acceptance")
            carrying = 0
            for path in files:
                for item in json.loads((ROOT / path).read_text(encoding="utf-8"))["requirements"]:
                    if item.get("status") != "verified" and item.get("evidence"):
                        carrying += 1
                        errors = []
                        vma.validate_item(item, set(), errors, path)
                        self.assertEqual(errors, [])
            print(f"non-verified requirements carrying evidence: {carrying}", file=sys.stderr)


if __name__ == "__main__":
    unittest.main(verbosity=1)
