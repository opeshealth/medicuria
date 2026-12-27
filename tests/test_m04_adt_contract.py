"""Handler<->contract parity for the M04 ADT workflow HTTP adapter (MEGA-600 M04-25, ADT adapter) and migration/overlay hygiene for V040-V042."""
import json, re, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
SPEC = json.loads((ROOT / 'contracts/openapi/medicuria-m04-adt-workflow-v1.json').read_text(encoding='utf-8'))
JAVA = (ROOT / 'services/clinical-core/src/main/java/org/medicuria/facility/AdtWorkflowHttpHandler.java').read_text(encoding='utf-8')
CORE = ROOT / 'services/clinical-core/db'

P = '/api/v1/clinical/adt'
ROUTES = {
    # V1163: the ward and reason of an admission request, and the list reception and the ward read
    ('GET', P + '/admission-requests'), ('POST', P + '/encounters/{id}/admission-request'),
    # V1176: when a doctor last saw each of the caller's stays, and a ward round note saved on a stay
    ('GET', P + '/doctor-rounds'), ('POST', P + '/encounters/{id}/doctor-round'),
    # The notes of one stay, whichever ward wrote them
    ('GET', P + '/encounters/{id}/rounds'),
    # V1240: a planned or signed discharge is taken back while the patient is in the bed
    ('POST', P + '/encounters/{id}/cancel-discharge'),
    ('GET', P + '/census'), ('GET', P + '/throughput/{id}'), ('GET', P + '/length-of-stay/{id}'),
    ('GET', P + '/encounters/{id}/outcome'), ('POST', P + '/encounters/{id}/outcome'),
    ('GET', P + '/outcomes'), ('POST', P + '/outcomes/{id}/confirm'), ('POST', P + '/outcomes/{id}/withdraw'),
    ('GET', P + '/encounters/{id}/consent'), ('POST', P + '/encounters/{id}/consent'),
    ('GET', P + '/wards/{id}/staff-grants'), ('POST', P + '/wards/{id}/staff-grants'),
    ('POST', P + '/staff-grants/{id}/revoke'), ('GET', P + '/outcomes-confirmed/{id}'),
}
# Routes mounted under /api/v1/clinical/adt by the ward-list handlers (services/clinical-core/.../wardlist), round 2.
WARD = ROOT / 'services/clinical-core/src/main/java/org/medicuria/wardlist'
WARD_ROUTES = {
    ('GET', P + '/ward-list-settings'): 'WardListSettings', ('POST', P + '/ward-list-settings'): 'WardListSettings',
    ('GET', P + '/ward-task-rules'): 'WardTaskRules', ('POST', P + '/ward-task-rules'): 'WardTaskRules',
    ('POST', P + '/ward-task-rules/{id}/decision'): 'WardTaskRules', ('POST', P + '/ward-task-rules/{id}/retire'): 'WardTaskRules',
    ('GET', P + '/encounters/{id}/fluid-balance'): 'FluidBalance', ('POST', P + '/encounters/{id}/fluid-balance'): 'FluidBalance',
    ('GET', P + '/encounters/{id}/stay-details'): 'StayDetails', ('POST', P + '/encounters/{id}/stay-details'): 'StayDetails',
    ('GET', P + '/ward-observation-settings'): 'WardObservationSettings', ('POST', P + '/ward-observation-settings'): 'WardObservationSettings',
    ('POST', P + '/ward-observation-settings/{id}/decision'): 'WardObservationSettings',
    ('GET', P + '/encounters/{id}/discharge-plan'): 'DischargePlan', ('POST', P + '/encounters/{id}/discharge-plan'): 'DischargePlan',
    ('GET', P + '/ward-register-counts'): 'WardRegisterCounts',
    ('GET', P + '/fluid-balance/totals'): 'FluidBalance',
}
ROUTES = ROUTES | set(WARD_ROUTES)
# operationId -> (handler, accepted body fields); each set must be an allow-list Set.of(...) in that handler.
WARD_FIELDS = {
    'changeWardListSettings': ('WardListSettings', {'commandId', 'leftListDays', 'shiftPlanDays', 'reasonCode', 'version'}),
    'proposeWardTaskRule': ('WardTaskRules', {'commandId', 'categoryCode', 'minutesBeforeOverdue', 'critical', 'escalateAfterMinutes', 'secondNurseVerifies', 'policyReference'}),
    'decideWardTaskRule': ('WardTaskRules', {'commandId', 'version', 'decision'}),
    'retireWardTaskRule': ('WardTaskRules', {'commandId', 'version', 'reason'}),
    'recordWardFluidBalanceEntry': ('FluidBalance', {'commandId', 'direction', 'description', 'volumeMl', 'measuredAt', 'correctsEntryId', 'startedAt', 'endedAt'}),
    'recordStayDetails': ('StayDetails', {'commandId', 'expectedRevision', 'admissionReason', 'responsibleDoctorId', 'responsibleDoctorSeenId', 'diet', 'allergies', 'resuscitationStatus'}),
    'proposeWardObservationSettings': ('WardObservationSettings', {'commandId', 'values', 'reasonCode'}),
    'decideWardObservationSettings': ('WardObservationSettings', {'commandId', 'decision', 'reasonCode'}),
    'recordDischargePlan': ('DischargePlan', {'commandId', 'expectedRevision', 'plannedDate', 'goingTo', 'medicines', 'followUp', 'awaitedResults'}),
}
FIELDS = {
    'proposeEncounterOutcome': {'commandId', 'patientId', 'outcome', 'reason', 'lastSeenAt', 'told', 'destination'}, 'cancelDischarge': {'commandId', 'patientId', 'reason'}, 'confirmEncounterOutcome': {'commandId', 'withoutPayment'},
    'withdrawEncounterOutcome': set(), 'recordAdmissionConsent': {'commandId', 'patientId', 'decision', 'basis', 'evidenceRef'},
    'recordAdmissionRequestDetails': {'commandId', 'patientId', 'reason', 'wardId'},
    'recordDoctorRound': {'commandId', 'patientId', 'noteId'},
    'grantWardPrivilege': {'staffId', 'privilege', 'validUntil'}, 'revokeWardPrivilege': set(),
}
FIELDS = FIELDS | {k: v for k, (_, v) in WARD_FIELDS.items()}

def allow_lists(src):
    exact = [frozenset(re.findall(r'"([A-Za-z]+)"', m.group(1) or '')) for m in re.finditer(r'allow\(body(?:,([^)]*))?\)', src)]
    # allowSome(body,Set.of(required...),Set.of(optional...)): the accepted fields are both sets together
    return exact + [frozenset(re.findall(r'"([A-Za-z]+)"', m.group(1) + m.group(2)))
                    for m in re.finditer(r'allowSome\(body,Set\.of\(([^)]*)\),Set\.of\(([^)]*)\)\)', src)]

class Parity(unittest.TestCase):
    def test_contract_routes_equal_handler_routes(self):
        got = {(m.upper(), re.sub(r'\{[A-Za-z]+\}', '{id}', p)) for p, ops in SPEC['paths'].items() for m in ops}
        self.assertEqual(got, ROUTES)
        for seg in ('census', 'throughput', 'length-of-stay', 'outcome', 'consent', 'staff-grants', 'confirm', 'withdraw', 'revoke'):
            self.assertIn(seg, JAVA)
    def test_request_fields_equal_handler_allow_lists(self):
        got = {op['operationId']: set(op['requestBody']['content']['application/json']['schema']['properties'])
               for ops in SPEC['paths'].values() for op in ops.values() if 'requestBody' in op}
        self.assertEqual(got, FIELDS)
        lists = allow_lists(JAVA)
        for name in ('proposeEncounterOutcome', 'confirmEncounterOutcome', 'withdrawEncounterOutcome', 'recordAdmissionConsent'):
            self.assertIn(frozenset(FIELDS[name]), lists, name)
        self.assertIn('Set.of("staffId","privilege","validUntil")', JAVA)
        for name, (handler, fields) in WARD_FIELDS.items():
            src = (WARD / (handler + 'HttpHandler.java')).read_text(encoding='utf-8')
            sets = [frozenset(re.findall(r'"([A-Za-z]+)"', m)) for m in re.findall(r'Set\.of\(([^)]*)\)', src)]
            self.assertIn(frozenset(fields), sets, name)
    def test_ward_routes_exist_in_their_handlers(self):
        for (_, path), handler in WARD_ROUTES.items():
            src = (WARD / (handler + 'HttpHandler.java')).read_text(encoding='utf-8')
            self.assertIn(path.rsplit('/', 1)[-1] if not path.endswith('}') else path.split('/')[-2], src, path)
    def test_security_everywhere_and_no_client_scope(self):
        for path, ops in SPEC['paths'].items():
            for m, op in ops.items():
                self.assertEqual(op['security'], [{'bearerAuth': []}])
                for c in ('400', '401', '403', '404', '503'):
                    self.assertIn(c, op['responses'], (path, m, c))
                if 'requestBody' in op:
                    schema = op['requestBody']['content']['application/json']['schema']
                    self.assertFalse(schema['additionalProperties'])
                    self.assertFalse({'tenantId', 'facilityId', 'actorId', 'role'} & set(schema['properties']))
    def test_handler_drift_is_detected(self):
        mutated = JAVA.replace('allow(body,"commandId","patientId","noteId")', 'allow(body,"commandId","extra")', 1)
        self.assertNotEqual(mutated, JAVA)
        self.assertIn(frozenset({'commandId', 'extra'}), allow_lists(mutated))

class Migrations(unittest.TestCase):
    NEW = ['V040__m04_ward_privilege_admission_consent', 'V041__m04_encounter_outcomes', 'V042__m04_bed_state_projection']
    def test_migrations_are_authority_free_and_force_rls(self):
        for name in self.NEW:
            code = re.sub(r'--[^\n]*', '', (CORE / 'migration' / (name + '.sql')).read_text(encoding='utf-8'))
            self.assertFalse(re.search(r'\bGRANT\s+\w+\s+ON\b|\bCREATE\s+POLICY\b|\bALTER\s+ROLE\b|\bDROP\s+TABLE\b', code, re.I), name)
            for table in re.findall(r'CREATE\s+TABLE\s+([a-z_]+)\s*\(', code, re.I):
                self.assertRegex(code, r'ALTER\s+TABLE\s+%s\s+FORCE\s+ROW\s+LEVEL\s+SECURITY' % table, (name, table))
                self.assertRegex(code, r'REVOKE\s+ALL\s+ON[^;]*\b%s\b[^;]*FROM\s+PUBLIC' % table, (name, table))
    def test_overlays_exist_and_are_scoped(self):
        for n in ('040', '041', '042'):
            f = list((CORE / 'runtime-authority').glob('R%s__*.sql' % n))
            self.assertEqual(len(f), 1, n)
            sql = f[0].read_text(encoding='utf-8')
            self.assertNotRegex(sql, r'(?i)\bGRANT\s+(ALL|DELETE|TRUNCATE)\b')
            self.assertNotRegex(sql, r'(?i)USING\s*\(\s*true\s*\)')
            for policy in re.findall(r'CREATE POLICY[^;]*;', sql, re.S):
                self.assertIn("current_setting('app.tenant_id'", policy)
                self.assertIn("current_setting('app.facility_id'", policy)

if __name__ == '__main__':
    unittest.main()
