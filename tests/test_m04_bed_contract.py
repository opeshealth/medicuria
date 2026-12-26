"""Handler<->contract parity for the M04 bed/occupancy HTTP adapter (MEGA-600 M04-25, bed adapter only)."""
import json, re, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
SPEC = json.loads((ROOT / 'contracts/openapi/medicuria-m04-bed-occupancy-v1.json').read_text(encoding='utf-8'))
JAVA = (ROOT / 'services/clinical-core/src/main/java/org/medicuria/facility/BedOccupancyHttpHandler.java').read_text(encoding='utf-8')

P = '/api/v1/clinical'
ROUTES = {
    ('POST', P + '/wards'), ('GET', P + '/wards/occupancy'), ('POST', P + '/wards/{id}/beds'), ('GET', P + '/wards/{id}/beds'),
    ('POST', P + '/beds/{id}/assignments'), ('POST', P + '/beds/{id}/service'),
    ('POST', P + '/bed-assignments/{id}/release'), ('POST', P + '/encounters/{id}/bed-transfer'), ('GET', P + '/encounters/{id}/bed'),
    ('GET', P + '/wards/{id}/rounds'), ('POST', P + '/wards/{id}/rounds'), ('POST', P + '/beds/{id}/meta'),
    # V482 ward setup: details, the round-frequency view and its maker-checker proposals
    ('POST', P + '/wards/{id}/details'), ('GET', P + '/wards/{id}/round-frequency'), ('POST', P + '/wards/{id}/round-frequency/proposals'),
    ('POST', P + '/ward-round-frequency-proposals/{id}/confirm'), ('POST', P + '/ward-round-frequency-proposals/{id}/withdraw'),
}
FIELDS = {
    'createWard': {'code', 'name', 'floor', 'wing', 'wardNumber'}, 'addBed': {'code'},
    'updateWardDetails': {'expectedRevision', 'floor', 'wing', 'wardNumber'},
    'proposeWardRoundFrequency': {'commandId', 'hours', 'reason'},
    'confirmWardRoundFrequency': {'commandId'}, 'withdrawWardRoundFrequency': {'commandId'}, 'assignBed': {'commandId', 'encounterId', 'patientId'},
    'setBedService': {'expectedRevision', 'inService'}, 'releaseBedAssignment': {'commandId', 'reason', 'withoutPayment'},
    'transferEncounterBed': {'commandId', 'toBedId', 'reason'},
    'setBedMarkers': {'expectedRevision', 'evs', 'iso', 'cohort', 'acuity', 'expectedDischarge'},
}
BOARD_JDBC = (ROOT / 'services/clinical-core/src/main/java/org/medicuria/facility/WardBoardJdbc.java').read_text(encoding='utf-8')

def round_fields():
    # The ward round body is checked as an exact key set (fixed keys plus WardBoardJdbc.CHECKS), not through allow().
    fixed = re.search(r'new HashSet<>\(List\.of\(([^)]*)\)\);keys\.addAll\(WardBoardJdbc\.CHECKS\)', JAVA).group(1)
    checks = re.search(r'CHECKS=List\.of\(([^)]*)\)', BOARD_JDBC).group(1)
    # Optional: the stay the page showed; a page of an older version does not send it.
    optional = re.search(r'if\(body\.containsKey\("([A-Za-z]+)"\)\)keys\.add\("\1"\)', JAVA).group(1)
    return {optional} | set(re.findall(r'"([A-Za-z0-9]+)"', fixed)) | set(re.findall(r'"([A-Za-z0-9]+)"', checks))

def allow_lists(src):
    exact = {frozenset(re.findall(r'"([A-Za-z]+)"', m.group(1))) for m in re.finditer(r'allow\(body,([^)]*)\)', src)}
    # allowSome(body,Set.of(required...),Set.of(optional...)): the accepted fields are both sets together
    some = {frozenset(re.findall(r'"([A-Za-z]+)"', m.group(1) + m.group(2)))
            for m in re.finditer(r'allowSome\(body,Set\.of\(([^)]*)\),Set\.of\(([^)]*)\)\)', src)}
    return exact | some

class Parity(unittest.TestCase):
    def test_contract_routes_equal_handler_routes(self):
        got = {(m.upper(), re.sub(r'\{[A-Za-z]+\}', '{id}', p)) for p, ops in SPEC['paths'].items() for m in ops}
        self.assertEqual(got, ROUTES)
        for seg in ('occupancy', 'beds', 'assignments', 'service', 'release', 'bed-transfer', 'bed-assignments', 'rounds', 'meta'):
            self.assertIn(seg, JAVA)
    def test_request_fields_equal_handler_allow_lists(self):
        got = {op['operationId']: set(op['requestBody']['content']['application/json']['schema']['properties'])
               for ops in SPEC['paths'].values() for op in ops.values() if 'requestBody' in op}
        self.assertEqual(got.pop('recordWardRound'), round_fields())
        self.assertEqual(got, FIELDS)
        self.assertEqual(allow_lists(JAVA), {frozenset(v) for v in FIELDS.values()})
    def test_security_everywhere_and_no_client_scope(self):
        for path, ops in SPEC['paths'].items():
            for m, op in ops.items():
                self.assertEqual(op['security'], [{'bearerAuth': []}])
                for c in ('401', '403', '404', '503'):
                    self.assertIn(c, op['responses'], (path, m, c))
                if 'requestBody' in op:
                    schema = op['requestBody']['content']['application/json']['schema']
                    self.assertFalse(schema['additionalProperties'])
                    self.assertFalse({'tenantId', 'facilityId', 'actorId', 'role'} & set(schema['properties']))
    def test_handler_drift_is_detected(self):
        mutated = JAVA.replace('allow(body,"commandId","hours","reason")', 'allow(body,"commandId","hours","reason","extra")', 1)
        self.assertNotEqual(mutated, JAVA)
        self.assertNotEqual(allow_lists(mutated), {frozenset(v) for v in FIELDS.values()})

if __name__ == '__main__':
    unittest.main()
