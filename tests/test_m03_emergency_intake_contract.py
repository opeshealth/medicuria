"""M03-S02 emergency intake: OpenAPI <-> Java handler parity and the no-scope / no-clinical-value invariants.
Static; PostgreSQL behaviour is covered by EmergencyIntakeHttpPgIntegrationTest. The existing triage contract is left untouched (asserted below)."""
import pathlib, re, unittest, yaml
ROOT = pathlib.Path(__file__).resolve().parents[1]
API = ROOT / 'contracts/openapi/medicuria-m03-emergency-intake-v1.yaml'
CC = ROOT / 'services/clinical-core/src/main/java/org/medicuria'
HANDLER = (CC / 'triage/EmergencyIntakeHttpHandler.java').read_text()
SERVICE = (CC / 'triage/TriageIntakeService.java').read_text()
FORBIDDEN = {'tenantId', 'facilityId', 'actorId', 'patientId_in', 'acuity', 'priority', 'disposition', 'presentingConcern', 'encounterId'}
REQ_FORBIDDEN = FORBIDDEN | {'patientId', 'caseId'}


def strings(java, name):
    m = re.search(name + r'=Set\.of\(([^)]*)\)', java)
    return set(re.findall(r'"([\w]+)"', m.group(1)))


class EmergencyIntakeContract(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d = yaml.safe_load(API.read_text())

    def test_single_path_post_and_bearer(self):
        self.assertEqual(list(self.d['paths']), ['/api/v1/triage/emergency-intake'])
        op = self.d['paths']['/api/v1/triage/emergency-intake']
        self.assertEqual(list(op), ['post'])
        self.assertEqual(op['post']['security'], [{'bearerAuth': []}])
        self.assertIn('PATH="/api/v1/triage/emergency-intake"', HANDLER)
        for c in ('200', '201', '400', '401', '403', '409', '503'):
            self.assertIn(c, op['post']['responses'])

    def test_request_fields_equal_handler_and_are_closed(self):
        s = self.d['components']['schemas']['EmergencyIntakeRequest']
        self.assertFalse(s['additionalProperties'])
        self.assertEqual(set(s['properties']), strings(HANDLER, 'FIELDS'))
        self.assertEqual(set(s['required']), strings(HANDLER, 'REQUIRED'))
        self.assertFalse(REQ_FORBIDDEN & set(s['properties']))

    def test_arrival_modes_equal_the_existing_channel_set(self):
        # The built-in ways are always taken; a hospital adds its own in the setting emergency.arrival_modes, so the contract gives a pattern and names the built-in ones.
        for form in ('EmergencyIntakeRequest', 'EmergencyKnownPatientIntakeRequest'):
            mode = self.d['components']['schemas'][form]['properties']['arrivalMode']
            named = set(re.findall(r'\b[A-Z]{3,}(?:_[A-Z]+)*\b', mode['description'].split(' are always taken')[0]))
            self.assertEqual(named, strings(SERVICE, 'ARRIVAL_CHANNELS'))
            for way in named:
                self.assertRegex(way, mode['pattern'])

    def test_result_closed_and_without_clinical_values(self):
        s = self.d['components']['schemas']['EmergencyIntakeResult']
        self.assertFalse(s['additionalProperties'])
        self.assertFalse((FORBIDDEN - {'patientId_in'}) & set(s['properties']))
        for f in s['properties']:
            self.assertIn(f, HANDLER)

    def test_scope_headers_are_refused_by_handler(self):
        for h in ('X-Tenant-Id', 'X-Facility-Id', 'X-Actor-Id', 'X-Patient-Id', 'X-Capabilities', 'X-Role', 'X-Clinical-Evidence', 'X-Forwarded-User'):
            self.assertIn('"%s"' % h, HANDLER)
        self.assertIn('triage:emergency-intake', HANDLER)

    def test_existing_triage_contract_is_untouched(self):
        d = yaml.safe_load((ROOT / 'contracts/openapi/medicuria-m03-triage-restricted-v1.yaml').read_text())
        self.assertNotIn('/api/v1/triage/emergency-intake', d['paths'])

    def test_drift_is_detected(self):
        mutated = HANDLER.replace('"estimatedAgeYears"', '"estimatedAgeYearsX"', 1)
        self.assertNotEqual(strings(mutated, 'FIELDS'), set(self.d['components']['schemas']['EmergencyIntakeRequest']['properties']))


if __name__ == '__main__':
    unittest.main()
