"""Handler<->contract parity for the M01 patient attribute adapter, and proof that no identifier vocabulary ships."""
import json, re, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
SPEC = json.loads((ROOT / 'contracts/openapi/medicuria-m01-patient-attributes-v1.json').read_text(encoding='utf-8'))
JAVA = (ROOT / 'services/clinical-core/src/main/java/org/medicuria/registration/PatientAttributeHttpHandler.java').read_text(encoding='utf-8')
V031 = (ROOT / 'services/clinical-core/db/migration/V031__m01_identity_attributes.sql').read_text(encoding='utf-8')
BASE = '/api/v1/clinical/patients'
ROUTES = {('POST', BASE + '/search'), ('POST', BASE + '/search-index/run'), ('GET', BASE + '/attribute-codes'), ('POST', BASE + '/attribute-codes'),
          ('POST', BASE + '/attribute-codes/{id}/decision'), ('POST', BASE + '/attribute-codes/{id}/retire'), ('POST', BASE + '/attributes/{id}/retire'),
          ('GET', BASE + '/{id}/attributes'), ('POST', BASE + '/{id}/attributes'),
          ('POST', BASE + '/attribute-codes/defaults')}

class Parity(unittest.TestCase):
    def test_routes(self):
        seen = {(m.upper(), re.sub(r'\{[A-Za-z]+\}', '{id}', p)) for p, ops in SPEC['paths'].items() for m in ops}
        self.assertEqual(seen, ROUTES)
    def test_bodies_equal_handler_allow_lists(self):
        lists = {frozenset(re.findall(r'"([A-Za-z0-9]+)"', m.group(1))) for m in re.finditer(r'allow\(b,([^)]*)\)', JAVA)}
        bodies = {frozenset(o['requestBody']['content']['application/json']['schema']['properties']) for ops in SPEC['paths'].values() for o in ops.values() if 'requestBody' in o}
        self.assertEqual(lists, bodies)
    def test_security_and_closed_bodies(self):
        for ops in SPEC['paths'].values():
            for o in ops.values():
                self.assertEqual(o['security'], [{'bearerAuth': []}])
                for c in ('401', '403', '404', '503'):
                    self.assertIn(c, o['responses'])
                if 'requestBody' in o:
                    s = o['requestBody']['content']['application/json']['schema']
                    self.assertFalse(s['additionalProperties'])
                    self.assertFalse({'tenantId', 'facilityId', 'actorId', 'role', 'capabilities'} & set(s['properties']))
    def test_no_seed_or_plaintext_value_column(self):
        self.assertNotRegex(V031, r'(?i)insert\s+into')
        self.assertNotRegex(V031, r'(?i)\b(value_text|plain|mrn)\b')
        self.assertNotIn('GRANT ', V031)

if __name__ == '__main__':
    unittest.main()
