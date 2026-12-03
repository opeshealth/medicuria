"""Handler<->contract parity for the M05 practitioner registry HTTP adapter."""
import json, re, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
SPEC = json.loads((ROOT / 'contracts/openapi/medicuria-m05-practitioner-registry-v1.json').read_text(encoding='utf-8'))
JAVA = (ROOT / 'services/clinical-core/src/main/java/org/medicuria/facility/PractitionerRegistryHttpHandler.java').read_text(encoding='utf-8')
P = '/api/v1/clinical'


def schema(op):
    return op['requestBody']['content']['application/json']['schema']


class Parity(unittest.TestCase):
    def test_routes_equal_the_handler_documentation(self):
        documented = {(m, re.sub(r'\{[A-Za-z]+\}', '{id}', p)) for m, p in re.findall(r'\* +(GET|POST) +(/api/v1/\S+)', JAVA)}
        got = {(m.upper(), re.sub(r'\{[A-Za-z]+\}', '{id}', p)) for p, ops in SPEC['paths'].items() for m in ops}
        self.assertEqual(got, documented)
        self.assertEqual(len(got), 7)

    def test_fields_equal_the_handler_allow_lists(self):
        allowed = []
        for required, optional in re.findall(r'only\(b,Set\.of\(([^)]*)\),(null|"[A-Za-z]+")\)', JAVA):
            names = set(re.findall(r'"([A-Za-z]+)"', required))
            allowed.append((frozenset(names), frozenset(names | set(re.findall(r'"([A-Za-z]+)"', optional)))))
        got = [(frozenset(schema(o)['required']), frozenset(schema(o)['properties'])) for ops in SPEC['paths'].values() for o in ops.values() if 'requestBody' in o]
        self.assertEqual(sorted(map(str, map(lambda x: (sorted(x[0]), sorted(x[1])), got))), sorted(map(str, map(lambda x: (sorted(x[0]), sorted(x[1])), allowed))))

    def test_closed_schemas_and_security_everywhere(self):
        for ops in SPEC['paths'].values():
            for op in ops.values():
                self.assertEqual(op['security'], [{'bearerAuth': []}])
                for code in ('401', '403', '404', '503'):
                    self.assertIn(code, op['responses'])
                if 'requestBody' in op:
                    self.assertFalse(schema(op)['additionalProperties'])
                    self.assertFalse({'tenantId', 'facilityId', 'actorId', 'verifiedBy', 'recordedBy', 'codes'} & set(schema(op)['properties']))


if __name__ == '__main__':
    unittest.main()
