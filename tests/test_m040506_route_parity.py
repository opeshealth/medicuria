"""Handler<->contract parity for the M04/M05/M06 longitudinal API (MEGA-600 M04-25/M05-25/M06-25)."""
import json, re, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
SPEC_PATH = ROOT / 'contracts/openapi/medicuria-m040506-restricted-v1.json'
JAVA_PATH = ROOT / 'services/clinical-core/src/main/java/org/medicuria/longitudinal/LongitudinalHttpHandler.java'

def handler_suffixes(java):
    marker = '/encounters/([0-9a-f-]{36})/('
    i = java.index(marker) + len(marker)
    body = java[i:java.index('")', i)]
    assert body.endswith(')'), body
    body = body[:-1]
    out = set()
    for alt in re.split(r'\|(?![^()]*\))', body):
        m = re.fullmatch(r'([a-z-]+)\(\?:/\[0-9a-f-\]\{36\}(/lineage)?\)\?', alt)
        if m:
            out.add(m.group(1))
            out.add(m.group(1) + '/{id}' + (m.group(2) or ''))
        else:
            assert re.fullmatch(r'[a-z-]+', alt), alt
            out.add(alt)
    return out

def contract_suffixes(spec):
    out = {}
    for k, v in spec['paths'].items():
        s = k.split('/encounters/{encounterId}/', 1)[1]
        s = re.sub(r'\{(noteId|observationId)\}', '{id}', s)
        out[s] = set(v)
    return out

class Parity(unittest.TestCase):
    def setUp(self):
        self.java = JAVA_PATH.read_text(encoding='utf-8')
        self.spec = json.loads(SPEC_PATH.read_text(encoding='utf-8'))
    def test_every_contract_path_is_routed_and_vice_versa(self):
        h = handler_suffixes(self.java)
        c = set(contract_suffixes(self.spec))
        # handler also routes the collection forms of notes/observations; contract documents item/collection per operation
        self.assertTrue(c <= h, f'contract paths not routed: {c - h}')
        self.assertEqual({x for x in h if '/' not in x} - {x.split('/')[0] for x in c}, set(), 'routed but undocumented')
    def test_methods_match_handler(self):
        c = contract_suffixes(self.spec)
        self.assertEqual(c['commands'], {'post'})
        for s, m in c.items():
            if s != 'commands':
                self.assertEqual(m, {'get'}, s)
        self.assertIn('"POST"', self.java); self.assertIn('"GET"', self.java)
    def test_capabilities_cover_every_route(self):
        for cap in ('encounter.write', 'note.write', 'observation.write', 'encounter.read', 'encounter.audit.read', 'note.read', 'observation.read'):
            self.assertIn(cap, self.java)
    def test_mutation_is_detected(self):
        mutated = self.java.replace('note-index|', '', 1)
        self.assertNotEqual(mutated, self.java)
        c = set(contract_suffixes(self.spec))
        self.assertIn('note-index', c)
        self.assertNotIn('note-index', handler_suffixes(mutated))
if __name__ == '__main__':
    unittest.main()
