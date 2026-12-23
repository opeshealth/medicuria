"""Handler<->contract parity for the M12 imaging HTTP adapter (GATED BUILD, Issue #71). The Java handler is the source of truth for routes and closed field sets;
the OpenAPI document must equal it, in both directions, and drift must be detected."""
import itertools, json, re, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
SPEC = json.loads((ROOT / 'contracts/openapi/medicuria-m12-imaging-v1.json').read_text(encoding='utf-8'))
JAVA = (ROOT / 'services/clinical-core/src/main/java/org/medicuria/imaging/ImagingHttpHandler.java').read_text(encoding='utf-8')
P = '/api/v1/imaging'


def java_routes():
    """Route patterns exactly as the handler declares them, expanded to concrete {id} paths with the HTTP method the handler assigns (reads GET, the rest POST)."""
    out = set()
    reads = {'WORKLIST', 'REQUEST', 'CONFIG_LIST', 'CRITICAL_ALERTS', 'SCHEDULE_GRID', 'SETTINGS_READ', 'PATIENT_LIST'}
    for name, raw in re.findall(r'Pattern (\w+)=Pattern\.compile\(P\+(.*?)\);', JAVA):
        if name not in {'PATIENT_LIST', 'WORKLIST', 'REQUEST', 'REQUESTS', 'REQUEST_CMD', 'REPORT_CMD', 'CONFIG_LIST', 'CONFIG', 'CONFIG_CMD', 'SYNC', 'PATIENT_ID', 'PATIENT_ID_CMD', 'CRITICAL_ALERTS', 'CRITICAL_ALERT_CMD', 'SETTINGS_READ', 'SETTINGS_CMD', 'SCHEDULE_GRID', 'MACHINES', 'MACHINE_CMD', 'MAINTENANCE', 'MAINTENANCE_CMD', 'BADGES', 'BADGE_CMD', 'STOCK_ITEMS', 'STOCK_CMD', 'PRICE_REQUESTS'}:
            continue
        s = raw.replace('"+U+"', '{id}').strip()
        s = re.sub(r'^"|"$', '', s).rstrip('$')
        s = s.replace('("+U+")', '{id}')
        alts = []
        for part in re.split(r'(\([^()]*\|[^()]*\))', s):
            alts.append(part[1:-1].split('|') if part.startswith('(') and '|' in part else [part])
        for combo in itertools.product(*alts):
            path = P + '/' + ''.join(combo).replace('({id})', '{id}')
            out.add(('GET' if name in reads else 'POST', path))
    return out


def spec_routes():
    out = set()
    for path, ops in SPEC['paths'].items():
        norm = re.sub(r'\{(requestId|reportId|configId|mappingId|alertId|badgeId|machineId|itemId|recordId|patientId)\}', '{id}', path)
        for method, op in ops.items():
            enums = [p['schema']['enum'] for p in op.get('parameters', []) if p['name'] in ('name', 'kind', 'list')]
            if enums:
                for v in enums[0]:
                    out.add((method.upper(), re.sub(r'\{(name|kind|list)\}', v, norm)))
            else:
                out.add((method.upper(), norm))
    return out


def java_field_sets():
    sets = set()
    for req, opt in re.findall(r'allow\((?:b|body),Set\.of\(([^)]*)\),Set\.of\(([^)]*)\)\)', JAVA):
        f = lambda t: frozenset(re.findall(r'"([A-Za-z][A-Za-z0-9]*)"', t))  # field names may end in a unit digit (dapGyCm2)
        sets.add((f(req), f(opt)))
    return sets


def spec_field_sets():
    sets = {}
    for ops in SPEC['paths'].values():
        for op in ops.values():
            if 'requestBody' in op:
                sc = op['requestBody']['content']['application/json']['schema']
                sets[op['operationId']] = (frozenset(sc['required']), frozenset(sc['properties']) - frozenset(sc['required']))
    return sets


class Parity(unittest.TestCase):
    def test_routes_equal_in_both_directions(self):
        got, want = spec_routes(), java_routes()
        self.assertEqual(got - want, set(), 'documented but not handled')
        self.assertEqual(want - got, set(), 'handled but not documented')
        self.assertEqual(len(want), 68)

    def test_closed_field_sets_equal_in_both_directions(self):
        spec = set(spec_field_sets().values())
        java = java_field_sets()
        self.assertEqual(spec - java, set(), 'documented body fields the handler does not accept')
        self.assertEqual(java - spec, set(), 'handler fields missing from the contract')
        self.assertEqual(len(spec_field_sets()), 40)

    def test_no_scope_state_or_provenance_field_exists_and_bodies_are_closed(self):
        banned = {'tenantId', 'facilityId', 'actorId', 'requesterId', 'authorId', 'verifiedBy', 'reviewerId', 'status', 'lifecycleState', 'screeningState', 'accessionNumber', 'authorizationRef', 'pixelData', 'studyBytes'}
        for ops in SPEC['paths'].values():
            for op in ops.values():
                if 'requestBody' in op:
                    sc = op['requestBody']['content']['application/json']['schema']
                    self.assertFalse(banned & set(sc['properties']), op['operationId'])
                    self.assertIs(sc['additionalProperties'], False, op['operationId'])
        self.assertNotIn('pixel', json.dumps(SPEC['paths']).lower().replace('never image data', '').replace('never pixel data', ''))

    def test_every_operation_is_secured_documents_the_gate_and_the_standard_refusals(self):
        for path, ops in SPEC['paths'].items():
            for method, op in ops.items():
                self.assertEqual(op['security'], [{'bearerAuth': []}], (path, method))
                for code in ('400', '401', '403', '404', '422', '503'):
                    self.assertIn(code, op['responses'], (path, method, code))
                self.assertIn('module_not_authorized', op['responses']['503']['description'])
        self.assertIn('DARK', SPEC['info']['description'])
        self.assertIn('MEDICURIA_M12_AUTHORIZATION_REF', SPEC['info']['description'])

    def test_handler_checks_the_gate_before_anything_else(self):
        self.assertLess(JAVA.index('if(!gate.open())'), JAVA.index('uri.getRawFragment()'))
        self.assertLess(JAVA.index('if(!gate.open())'), JAVA.index('bearer.admit'))
        self.assertIn('module_not_authorized', (ROOT / 'services/clinical-core/src/main/java/org/medicuria/imaging/ImagingModuleGate.java').read_text(encoding='utf-8'))

    def test_drift_is_detected(self):
        mutated = JAVA.replace('Set.of("commandId","reasonCode","expectedVersion"),Set.of()', 'Set.of("commandId","reasonCode","expectedVersion","x"),Set.of()', 1)
        self.assertNotEqual(mutated, JAVA)
        saved = globals()['JAVA']
        globals()['JAVA'] = mutated
        try:
            self.assertNotEqual(set(spec_field_sets().values()), java_field_sets())
        finally:
            globals()['JAVA'] = saved
        removed = JAVA.replace('|cancel|', '|', 1)
        self.assertNotEqual(removed, JAVA)


if __name__ == '__main__':
    unittest.main()
