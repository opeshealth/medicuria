"""M03 acuity policy: OpenAPI <-> Java route parity and the no-built-in-scale invariants. Static; PostgreSQL behaviour is covered by TriageAcuityPolicyPgIntegrationTest."""
import pathlib, re, unittest, yaml
ROOT = pathlib.Path(__file__).resolve().parents[1]
API = ROOT / 'contracts/openapi/medicuria-m03-acuity-policy-v1.yaml'
CC = ROOT / 'services/clinical-core'
HANDLER = (CC / 'src/main/java/org/medicuria/triage/TriageAcuityPolicyHttpHandler.java').read_text()


class AcuityPolicyContract(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d = yaml.safe_load(API.read_text())

    def test_paths_methods_and_bearer(self):
        d = self.d
        self.assertEqual(set(d['paths']), {'/api/v1/triage/acuity-policy', '/api/v1/triage/acuity-policy/{policyId}/activate', '/api/v1/triage/acuity-policy/{policyId}/reject'})
        self.assertEqual(list(d['paths']['/api/v1/triage/acuity-policy']), ['get', 'post'])
        for verbs in d['paths'].values():
            for op in verbs.values():
                self.assertEqual(op['security'], [{'bearerAuth': []}])
        self.assertIn('/api/v1/triage/acuity-policy(?:/(', HANDLER)
        self.assertIn('(activate|reject)', HANDLER)

    def test_schemas_closed_and_no_scope_fields(self):
        s = self.d['components']['schemas']
        for k in ('AcuityLabelInput', 'AcuityPolicyProposal', 'AcuityReview', 'AcuityPolicyView'):
            self.assertFalse(s[k]['additionalProperties'], k)
            for forbidden in ('tenantId', 'facilityId', 'actorId', 'proposedBy'):
                self.assertNotIn(forbidden, s[k].get('properties', {}))
        self.assertEqual(s['AcuityPolicyProposal']['properties']['labels']['maxItems'], 32)

    def test_handler_fields_match_schema(self):
        s = self.d['components']['schemas']
        for f in list(s['AcuityLabelInput']['properties']) + list(s['AcuityPolicyProposal']['properties']):
            self.assertIn('"%s"' % f, HANDLER, f)

    def test_no_seeded_scale_in_migration_or_source(self):
        v = (CC / 'db/migration/V035__m03_acuity_policy.sql').read_text()
        self.assertNotRegex(v, r'(?i)INSERT\s+INTO')
        self.assertIn('FORCE ROW LEVEL SECURITY', v)
        self.assertNotRegex(v, r'(?i)\bGRANT\b|CREATE\s+POLICY')
        r = (CC / 'db/runtime-authority/R036__m03_acuity_policy_runtime_scope.sql').read_text()
        self.assertIn('CREATE POLICY', r)
        self.assertNotIn('DELETE', r)
        for f in ('TriageAcuityPolicy.java', 'TriageAcuityPolicyJdbc.java', 'TriageAcuityPolicyHttpHandler.java'):
            src = (CC / 'src/main/java/org/medicuria/triage' / f).read_text()
            self.assertNotRegex(src, r'(?i)"(red|orange|yellow|green|blue|immediate|emergent|urgent|resuscitation)"', f)

    def test_gateway_enforcement_is_wired_to_priority_actions_only(self):
        g = (CC / 'src/main/java/org/medicuria/triage/TriageAuthenticatedCommandGateway.java').read_text()
        self.assertIn('policy.require(input.text())', g)
        self.assertIn('no active acuity policy', g)


if __name__ == '__main__':
    unittest.main()
