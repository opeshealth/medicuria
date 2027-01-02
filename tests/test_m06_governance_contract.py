"""Handler<->contract parity for the M06 observation governance API (ObservationGovernanceHttpHandler)."""
import json, re, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
SPEC = ROOT / 'contracts/openapi/medicuria-m06-observation-governance-v1.json'
JAVA = ROOT / 'services/clinical-core/src/main/java/org/medicuria/observation/ObservationGovernanceHttpHandler.java'
ALERTS = ROOT / 'services/clinical-core/src/main/java/org/medicuria/observation/ObservationAlertJdbc.java'
JDBC = ROOT / 'services/clinical-core/src/main/java/org/medicuria/observation/ObservationGovernanceJdbc.java'

def handler_routes(java):
    m = re.search(r'ROUTE=Pattern\.compile\("\^"\+BASE\+"\(\?:\(observation-policies\)\(\?:/\("\+U\+"\)/\(([a-z|]+)\)\)\?\|\(observation-quarantine\)\(\?:/\("\+U\+"\)/\(([a-z|]+)\)\)\?\|\(observation-alerts\)\(\?:/\("\+U\+"\)/\(([a-z|]+)\)\)\?\|\(observation-settings\)\|\(observation-corrections\)\|\(observation-device-verification\)\(\?:/\((mode)\)\|/proposals/\("\+U\+"\)/\(([a-z|]+)\)\)\?\|\(observation-critical-limits\)\((/standard)\)\?\)\$"\)', java)
    assert m, 'route pattern changed; update the parity test'
    out = {'/api/v1/clinical/observation-policies': {'get', 'post'}, '/api/v1/clinical/observation-quarantine': {'get'}, '/api/v1/clinical/observation-alerts': {'get'}, '/api/v1/clinical/observation-settings': {'get', 'post'}}
    for a in m.group(1).split('|'):
        out['/api/v1/clinical/observation-policies/{policyId}/' + a] = {'post'}
    for a in m.group(2).split('|'):
        out['/api/v1/clinical/observation-quarantine/{quarantineId}/' + a] = {'post'}
    for a in m.group(3).split('|'):
        out['/api/v1/clinical/observation-alerts/{alertId}/' + a] = {'post'}
    out['/api/v1/clinical/observation-corrections'] = {'get'}
    out['/api/v1/clinical/observation-critical-limits'] = {'get'}
    out['/api/v1/clinical/observation-critical-limits' + m.group(6)] = {'get'}
    out['/api/v1/clinical/observation-device-verification'] = {'get', 'post'}
    out['/api/v1/clinical/observation-device-verification/' + m.group(4)] = {'post'}
    for a in m.group(5).split('|'):
        out['/api/v1/clinical/observation-device-verification/proposals/{proposalId}/' + a] = {'post'}
    return out

class Parity(unittest.TestCase):
    def setUp(self):
        self.java = JAVA.read_text(encoding='utf-8')
        self.jdbc = JDBC.read_text(encoding='utf-8')
        self.spec = json.loads(SPEC.read_text(encoding='utf-8'))
    def test_paths_and_methods_match_handler(self):
        want = handler_routes(self.java)
        got = {k: set(v) for k, v in self.spec['paths'].items()}
        self.assertEqual(got, want)
    def test_capabilities_match_store(self):
        caps = set(re.findall(r'need\(\w+,"([^"]+)"\)', self.jdbc))
        caps |= set(re.findall(r'"(observation:alert_\w+)"', ALERTS.read_text(encoding='utf-8')))
        caps |= set(re.findall(r'MANAGE="([^"]+)"', (ROOT / 'services/clinical-core/src/main/java/org/medicuria/safety/FacilitySafetySettings.java').read_text(encoding='utf-8')))
        used = {op['x-required-capability'] for p in self.spec['paths'].values() for op in p.values()}
        self.assertTrue(used <= caps, used - caps)
        for c in ('observation:policy_propose', 'observation:policy_review', 'observation:policy_read', 'observation:quarantine_read', 'observation:quarantine_resolve', 'observation:quarantine_reenter', 'observation:alert_read', 'observation:alert_acknowledge', 'observation:alert_act', 'observation:alert_escalate', 'observation:settings_manage'):
            self.assertIn(c, used)
    def test_every_operation_is_bearer_secured_and_fails_closed(self):
        for p in self.spec['paths'].values():
            for op in p.values():
                self.assertEqual(op['security'], [{'bearerAuth': []}])
                self.assertIn('401', op['responses']); self.assertIn('503', op['responses'])
    def test_status_codes_match_handler(self):
        for code in ('permission_denied', 'maker_checker', 'invalid_policy', 'quarantine_resolved'):
            self.assertIn('"' + code + '"', self.java)
        self.assertIn('r.replayed()?200:201', self.java)
    def test_proposal_schema_matches_handler_fields(self):
        s = self.spec['components']['schemas']['PolicyProposal']
        m = re.search(r'allow\(body,Set\.of\(([^)]*)\),Set\.of\(([^)]*)\)\);\s*PolicyKind', self.java)
        self.assertTrue(m)
        req = set(re.findall(r'"(\w+)"', m.group(1))); opt = set(re.findall(r'"(\w+)"', m.group(2)))
        self.assertEqual(set(s['required']), req); self.assertEqual(set(s['properties']), req | opt)
    def test_no_threshold_or_default_policy_in_contract(self):
        txt = SPEC.read_text(encoding='utf-8')
        self.assertNotRegex(txt, r'"(default|example)"')
    def test_mutation_is_detected(self):
        mutated = self.java.replace('activate|reject|retire', 'activate|reject')
        self.assertNotEqual(mutated, self.java)
        with self.assertRaises(AssertionError):
            self.assertEqual({k: set(v) for k, v in self.spec['paths'].items()}, handler_routes(mutated))
if __name__ == '__main__':
    unittest.main()
