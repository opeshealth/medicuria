#!/usr/bin/env python3
"""Evidence issuance: route and DTO parity, and the authority rules that must stay out of the runtime role."""
import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
CONTRACT = json.loads((ROOT / "contracts/openapi/medicuria-operations-evidence-issuance-v1.json").read_text(encoding="utf-8"))
JAVA = ROOT / "services/operations-core/src/main/java/org/medicuria/operations"
API = (JAVA / "EvidenceIssuanceApi.java").read_text(encoding="utf-8")
SERVICE = (JAVA / "EvidenceIssuanceService.java").read_text(encoding="utf-8")
DB = ROOT / "services/operations-core/db"
OVERLAY = (DB / "runtime-authority/R001__evidence_issuer_scope.sql").read_text(encoding="utf-8")
MIGRATION = (DB / "migration/V032__evidence_issuance_requests.sql").read_text(encoding="utf-8")


class EvidenceIssuanceContractTest(unittest.TestCase):
    def test_routes_match_the_controller_exactly(self):
        base = re.search(r'@RequestMapping\("([^"]+)"\)', API).group(1)
        java = {(m.lower(), base + p) for m, p in re.findall(r'@(Get|Post|Put|Patch|Delete)Mapping\("([^"]+)"\)', API)}
        contract = {(m, p) for p, ops in CONTRACT["paths"].items() for m in ops}
        self.assertEqual(java, contract)
        self.assertEqual(API.count("requireAuthoritativeGrant"), len(java), "every route needs the workforce gate")

    def test_request_dtos_match_the_java_records(self):
        schemas = CONTRACT["components"]["schemas"]
        for record, schema in (("EvidenceRequest", "EvidenceRequest"), ("EvidenceDecision", "EvidenceDecision")):
            fields = re.search(r"record " + record + r"\(([^)]+)\)", SERVICE, re.S).group(1)
            names = {part.split()[-1] for part in fields.split(",")}
            self.assertEqual(names, set(schemas[schema]["properties"]), record)

    def test_negative_runtime_role_gains_nothing(self):
        self.assertNotIn("TO medicuria_operations_runtime", OVERLAY)
        self.assertNotIn("TO medicuria_operations_runtime", MIGRATION)

    def test_negative_migration_stays_authority_free_and_issuer_has_no_password(self):
        self.assertIsNone(re.search(r"\bGRANT\s+\w+|\bCREATE\s+POLICY\b", MIGRATION, re.I))
        self.assertNotIn("PASSWORD", OVERLAY.upper().replace("HOLDS NO PASSWORD", ""))

    def test_negative_issuer_cannot_change_workflow_records(self):
        grants = " ".join(re.findall(r"GRANT\s+([A-Z,]+(?:\([^)]*\))?)\s+ON\s+medicuria_operations\.items", OVERLAY))
        self.assertEqual("SELECT", grants)


if __name__ == "__main__":
    unittest.main()
