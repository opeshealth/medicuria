"""Handler<->contract parity for the M04 ADT workflow HTTP adapter (MEGA-600 M04-25, ADT adapter) and migration/overlay hygiene for V040-V042."""
import json, re, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
SPEC = json.loads((ROOT / 'contracts/openapi/synqoria-m04-adt-workflow-v1.json').read_text(encoding='utf-8'))
JAVA = (ROOT / 'services/clinical-core/src/main/java/org/synqoria/facility/AdtWorkflowHttpHandler.java').read_text(encoding='utf-8')
CORE = ROOT / 'services/clinical-core/db'

P = '/api/v1/clinical/adt'
ROUTES = {
    ('GET', P + '/census'), ('GET', P + '/throughput/{id}'), ('GET', P + '/length-of-stay/{id}'),
    ('GET', P + '/encounters/{id}/outcome'), ('POST', P + '/encounters/{id}/outcome'),
    ('POST', P + '/outcomes/{id}/confirm'), ('POST', P + '/outcomes/{id}/withdraw'),
    ('GET', P + '/encounters/{id}/consent'), ('POST', P + '/encounters/{id}/consent'),
    ('GET', P + '/wards/{id}/staff-grants'), ('POST', P + '/wards/{id}/staff-grants'),
    ('POST', P + '/staff-grants/{id}/revoke'),
}
FIELDS = {
    'proposeEncounterOutcome': {'commandId', 'patientId', 'outcome', 'reason'}, 'confirmEncounterOutcome': {'commandId'},
    'withdrawEncounterOutcome': set(), 'recordAdmissionConsent': {'commandId', 'patientId', 'decision', 'basis', 'evidenceRef'},
    'grantWardPrivilege': {'staffId', 'privilege', 'validUntil'}, 'revokeWardPrivilege': set(),
}

def allow_lists(src):
    return [frozenset(re.findall(r'"([A-Za-z]+)"', m.group(1) or '')) for m in re.finditer(r'allow\(body(?:,([^)]*))?\)', src)]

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
        mutated = JAVA.replace('allow(body,"commandId")', 'allow(body,"commandId","extra")', 1)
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


class NoPermissivePlacementPath(unittest.TestCase):
    """Decision (coordinator): no production code path may place a patient without ward privilege, consent and encounter binding."""
    def test_main_sources_have_no_unguarded_placement_constructor(self):
        facility = ROOT / 'services/clinical-core/src/main/java/org/synqoria/facility'
        jdbc = (facility / 'BedOccupancyJdbc.java').read_text(encoding='utf-8')
        handler = (facility / 'BedOccupancyHttpHandler.java').read_text(encoding='utf-8')
        self.assertNotIn('PlacementGuard NONE', jdbc)
        self.assertNotIn('PlacementGuard.NONE', jdbc + handler)
        self.assertNotIn('public BedOccupancyJdbc(Connections connections){', jdbc)
        self.assertIsNone(re.search(r'public BedOccupancyHttpHandler\(BearerAdmission bearer,ScopedConnections connections,Clock clock\)\s*\{', handler))
        self.assertIn('PlacementGuard DENY_ALL', jdbc)
    def test_the_permissive_guard_exists_only_in_test_sources(self):
        main = ROOT / 'services/clinical-core/src/main'
        for f in main.rglob('*.java'):
            self.assertNotIn('EXCLUSIVITY_ONLY', f.read_text(encoding='utf-8'), str(f))
        self.assertTrue((ROOT / 'services/clinical-core/src/it/java/org/synqoria/facility/TestPlacementGuards.java').exists())
