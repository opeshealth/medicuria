"""Medicuria: guard complete 40-module exclusive ownership and review-gated source.

This checks the programme plan only. It does NOT assert that any module has been built,
tested in production, or clinically accepted.
"""
import json
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
REGISTER = ROOT / "registers/production-completion-ownership-40-v1.json"
CANON = ROOT / "registers/canonical-modules.json"
UNKNOWN = {f"M{x:02d}" for x in range(7, 16)} | {f"M{x:02d}" for x in range(17, 21)} | {"M36"}
ALLOWED = {"claude_original", "claude_newest"}
GATES = {
    "full_requirement_traceability",
    "real_functional_API_DB_UI_integration",
    "restricted_role_force_RLS_and_cross_cell_negative_tests",
    "identity_consent_RBAC_ABAC_audit",
    "idempotency_concurrency_rollback_outbox",
    "EN_FR_responsive_accessible_workflows",
    "applicable_reports_printables_mobile_integrations",
    "current_HEAD_required_CI_green",
    "staging_deployment_backup_restore_observability",
    "independent_security_clinical_legal_acceptance_when_applicable",
}

class CompletionOwnershipTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.program = json.loads(REGISTER.read_text(encoding="utf-8"))
        cls.canon = json.loads(CANON.read_text(encoding="utf-8"))
        cls.modules = cls.program["modules"]

    def test_every_canonical_module_exactly_once(self):
        expected = [m["id"] for m in self.canon["module_register"]]
        actual = [m["id"] for m in self.modules]
        self.assertEqual(len(expected), 40)
        self.assertEqual(len(actual), 40)
        self.assertEqual(len(set(actual)), 40)
        self.assertEqual(set(actual), set(expected))

    def test_every_module_one_owner_with_unique_execution_order(self):
        seen = set()
        for module in self.modules:
            self.assertIn(module["owner"], ALLOWED, module["id"])
            key = module["owner"], module["executionOrder"]
            self.assertNotIn(key, seen, f"duplicate task slot: {key}")
            self.assertGreater(module["executionOrder"], 0)
            seen.add(key)
        actual = {owner: sum(m["owner"] == owner for m in self.modules) for owner in ALLOWED}
        self.assertEqual(actual, self.program["ownerModuleCounts"])

    def test_two_exclusive_claude_pools_with_sequential_ten_worker_slots(self):
        self.assertEqual(self.program["ownerModuleCounts"], {
            "claude_original": 20,
            "claude_newest": 20,
        })
        pools = self.program["workerPools"]
        seen = set()
        for owner in ALLOWED:
            pool = pools[owner]
            self.assertEqual(pool["maxParallelWorkers"], 10)
            self.assertEqual(len(pool["slots"]), 10)
            for slot in pool["slots"]:
                self.assertIn(slot["slot"], range(1, 11))
                self.assertEqual(len(slot["modulesInOrder"]), 2)
                for position, module_id in enumerate(slot["modulesInOrder"], 1):
                    self.assertNotIn(module_id, seen)
                    seen.add(module_id)
                    module = next(m for m in self.modules if m["id"] == module_id)
                    self.assertEqual(module["owner"], owner)
                    self.assertEqual(module["workerSlot"], slot["slot"])
                    self.assertEqual(module["slotSequence"], position)
        self.assertEqual(len(seen), 40)

    def test_unknown_modules_are_read_only_until_independent_human_review(self):
        self.assertEqual(self.program["unknownGatedCount"], len(UNKNOWN))
        for m in self.modules:
            if m["id"] in UNKNOWN:
                self.assertEqual(m["executionStage"], "reserved_after_issue_71_recovery_review", m["id"])
                self.assertEqual(
                    m["implementationAuthorization"],
                    "source_recovery_and_requirements_only_until_independent_review_and_explicit_implementation_authorization",
                    m["id"],
                )
            else:
                self.assertNotEqual(m["executionStage"], "reserved_after_issue_71_recovery_review", m["id"])

    def test_no_unverified_production_readiness_claims(self):
        for m in self.modules:
            self.assertEqual(m["engineeringAcceptance"], "not_accepted_until_full_spec_coverage_and_tests", m["id"])
            self.assertEqual(m["productionReadiness"], "not_verified", m["id"])
            self.assertIsNone(m["acceptanceEvidence"], m["id"])
            self.assertTrue(GATES.issubset(set(m["qualityGates"])), m["id"])

    def test_canonical_architecture_and_ui_are_required_for_every_module(self):
        for m in self.modules:
            self.assertIn("docs/authority/MEDICURIA_Platform_Architecture_v2.1.md", m["requirementsAuthority"], m["id"])
            self.assertIn("docs/authority/MEDICURIA_UIUX_Master_v1.1.md", m["requirementsAuthority"], m["id"])

if __name__ == "__main__":
    unittest.main()
