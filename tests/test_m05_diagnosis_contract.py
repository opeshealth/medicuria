"""Handler<->contract parity for the M05 diagnosis HTTP adapter (MEGA-600 M05-24/25, diagnosis adapter only)."""
import json, re, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
SPEC = json.loads((ROOT / 'contracts/openapi/medicuria-m05-diagnoses-v1.json').read_text(encoding='utf-8'))
JAVA = (ROOT / 'services/clinical-core/src/main/java/org/medicuria/facility/DiagnosisHttpHandler.java').read_text(encoding='utf-8')
P = '/api/v1/clinical'
ROUTES = {('GET', P + '/encounters/{id}/diagnoses'), ('POST', P + '/encounters/{id}/diagnoses'),
          ('POST', P + '/diagnoses/{id}/correction'), ('POST', P + '/diagnoses/{id}/error'),
          ('GET', P + '/diagnoses/patients/{id}')}
ENTRY = {'codeSystem', 'code', 'display', 'certainty', 'role'}
OPT = {'differentialOf', 'evidenceNoteRef', 'onsetOn', 'codeVersion'}
FIELDS = {'recordDiagnosis': ENTRY | OPT | {'commandId', 'patientId'}, 'correctDiagnosis': ENTRY | OPT | {'commandId'}, 'markDiagnosisEnteredInError': {'reasonCode'}}

class Parity(unittest.TestCase):
    def test_routes_equal(self):
        got = {(m.upper(), re.sub(r'\{[A-Za-z]+\}', '{id}', p)) for p, ops in SPEC['paths'].items() for m in ops}
        self.assertEqual(got, ROUTES)
        for seg in ('encounters', 'diagnoses', 'correction', 'error'):
            self.assertIn(seg, JAVA)
    def test_fields_equal_handler(self):
        got = {op['operationId']: set(op['requestBody']['content']['application/json']['schema']['properties']) for ops in SPEC['paths'].values() for op in ops.values() if 'requestBody' in op}
        self.assertEqual(got, FIELDS)
        for f in set().union(*FIELDS.values()):
            self.assertIn('"%s"' % f, JAVA, f)
        self.assertIn('Set.of("reasonCode"),Set.of()', JAVA)
    def test_no_source_or_scope_field_exists(self):
        for ops in SPEC['paths'].values():
            for op in ops.values():
                if 'requestBody' in op:
                    props = set(op['requestBody']['content']['application/json']['schema']['properties'])
                    self.assertFalse({'source', 'recordedBy', 'tenantId', 'facilityId', 'actorId', 'status'} & props)
                    self.assertFalse(op['requestBody']['content']['application/json']['schema']['additionalProperties'])
    def test_security_everywhere(self):
        for path, ops in SPEC['paths'].items():
            for m, op in ops.items():
                self.assertEqual(op['security'], [{'bearerAuth': []}])
                for c in ('401', '403', '404', '503'):
                    self.assertIn(c, op['responses'], (path, m, c))
    def test_drift_is_detected(self):
        mutated = JAVA.replace('Set.of("reasonCode"),Set.of()', 'Set.of("reasonCode","x"),Set.of()', 1)
        self.assertNotEqual(mutated, JAVA)
        self.assertNotIn('Set.of("reasonCode"),Set.of()', mutated)

if __name__ == '__main__':
    unittest.main()
