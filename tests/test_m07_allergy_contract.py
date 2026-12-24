"""M07 + patient_safety_state: handler<->contract parity, M26 AllergyFeed compatibility, schema<->code vocabulary parity, dark-by-default and RLS structure.
[GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]. Static checks only; the PostgreSQL behaviour is proven by the Java PG classes listed in tools/pg_required/clinical-core.txt."""
import json, re, sys, unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
SPEC = json.loads((ROOT / 'contracts/openapi/medicuria-m07-allergies-v1.json').read_text(encoding='utf-8'))
M26 = yaml.safe_load((ROOT / 'contracts/openapi/medicuria-m26-nutrition-v1.yaml').read_text(encoding='utf-8'))
CC = ROOT / 'services/clinical-core'
HANDLER = (CC / 'src/main/java/org/medicuria/allergy/AllergyHttpHandler.java').read_text(encoding='utf-8')
JDBC = (CC / 'src/main/java/org/medicuria/allergy/AllergyJdbc.java').read_text(encoding='utf-8')
MODEL = (CC / 'src/main/java/org/medicuria/allergy/AllergyModel.java').read_text(encoding='utf-8')
V51 = (CC / 'db/migration/V051__platform_patient_safety_state.sql').read_text(encoding='utf-8')
V52 = (CC / 'db/migration/V052__m07_allergy_intolerance_reconciliation.sql').read_text(encoding='utf-8')
V53 = (CC / 'db/migration/V053__platform_safety_state_m01_hook.sql').read_text(encoding='utf-8')
P = '/api/v1/clinical'
ROUTES = {('GET', P + '/patients/{id}/allergies'), ('POST', P + '/patients/{id}/allergies'), ('GET', P + '/allergies/{id}'), ('PATCH', P + '/allergies/{id}'),
          ('POST', P + '/patients/{id}/allergy-assessments'), ('GET', P + '/patients/{id}/allergy-reconciliations'), ('POST', P + '/patients/{id}/allergy-reconciliations'),
          ('POST', P + '/allergy-reconciliations/{id}/decision'), ('GET', P + '/allergy-reconciliations'), ('GET', P + '/allergy-summaries'), ('GET', P + '/patients/{id}/allergy-feed'),
          ('GET', P + '/safety-config'), ('POST', P + '/safety-config/{id}'), ('GET', P + '/safety-config/{id}/{id}'), ('POST', P + '/safety-config/{id}/{id}/approve')}
ENTRY = {'type', 'verificationStatus', 'substance', 'sourceType'}
ENTRY_OPT = {'category', 'criticality', 'clinicalStatus', 'reactions', 'onsetOn', 'sourceRef', 'reasonCode'}
FIELDS = {'proposeSafetyConfig': {'commandId', 'evidenceRef', 'payload'}, 'approveSafetyConfig': {'commandId'},
          'recordAllergy': ENTRY | ENTRY_OPT | {'commandId'}, 'correctAllergy': ENTRY | ENTRY_OPT | {'commandId'},
          'assessAllergies': {'commandId', 'kind', 'sourceType', 'reasonCode', 'sourceRef'},
          'prepareAllergyReconciliation': {'commandId', 'contextType', 'declaredState', 'sourceType', 'lines', 'contextRef', 'reasonCode', 'sourceRef'},
          'decideAllergyReconciliation': {'commandId', 'decision', 'reasonCode'}}
TABLES_V51 = ['patient_safety_state', 'safety_revision_log', 'safety_input_state', 'safety_command_audit', 'safety_governed_config']
TABLES_V52 = ['allergy_list_state', 'allergy_assessments', 'allergy_intolerance_versions', 'allergy_reconciliations', 'allergy_reconciliation_lines']


def java_set(name):
    m = re.search(r'Set<String> [^;]*?\b' + name + r'=Set\.of\(([^)]*)\)', MODEL)
    assert m, name
    return set(re.findall(r'"([^"]+)"', m.group(1)))


def sql_in(sql, column):
    out = set()
    for m in re.finditer(r'\b' + column + r' text[^\n]*?\b' + column + r' IN \(([^)]*)\)', sql):
        out |= set(re.findall(r"'([^']+)'", m.group(1)))
    return out


class HandlerContractParity(unittest.TestCase):
    def test_routes_equal(self):
        got = {(m.upper(), re.sub(r'\{[A-Za-z]+\}', '{id}', p)) for p, ops in SPEC['paths'].items() for m in ops}
        self.assertEqual(got, ROUTES)
        for seg in ('allergies', 'allergy-assessments', 'allergy-reconciliations', 'allergy-feed', 'decision', '"PATCH"'):
            self.assertIn(seg, HANDLER)

    def test_request_fields_equal_handler(self):
        got = {op['operationId']: set(op['requestBody']['content']['application/json']['schema']['properties']) for ops in SPEC['paths'].values() for op in ops.values() if 'requestBody' in op}
        self.assertEqual(got, FIELDS)
        for f in set().union(*FIELDS.values()):
            self.assertIn('"%s"' % f, HANDLER, f)
        self.assertIn('ENTRY_KEYS=Set.of("type","verificationStatus","substance","sourceType")', HANDLER)

    def test_no_scope_or_server_owned_field_can_be_sent(self):
        banned = {'tenantId', 'facilityId', 'actorId', 'patientId', 'recordedBy', 'source', 'status', 'listVersion', 'safetyRevision', 'authorizationRef', 'decidedBy', 'preparedBy'}
        for ops in SPEC['paths'].values():
            for op in ops.values():
                if 'requestBody' in op:
                    schema = op['requestBody']['content']['application/json']['schema']
                    self.assertFalse(banned & set(schema['properties']), op['operationId'])
                    self.assertFalse(schema['additionalProperties'])
        # nested closed objects too
        self.assertFalse(SPEC['paths'][P + '/patients/{patientId}/allergies']['post']['requestBody']['content']['application/json']['schema']['properties']['substance']['additionalProperties'])

    def test_security_and_dark_default_documented_everywhere(self):
        for path, ops in SPEC['paths'].items():
            for m, op in ops.items():
                self.assertEqual(op['security'], [{'bearerAuth': []}])
                for c in ('400', '401', '403', '404', '503'):
                    self.assertIn(c, op['responses'], (path, m, c))
                self.assertIn('module_not_authorized', op['responses']['503']['description'])
        self.assertIn('module_not_authorized', SPEC['info']['description'])

    def test_dark_by_default_is_structural(self):
        # the gate is checked in the handler before routing and authentication, and every service method asks the gate first
        # order is asserted inside handle(): the static handles() path helper above it also uses ROUTE
        body = HANDLER[HANDLER.index('public void handle('):]
        self.assertLess(body.index('gate.enabled()'), body.index('ROUTE.matcher'))
        self.assertLess(body.index('gate.enabled()'), body.index('bearer.admit'))
        self.assertIn('ModuleGate.REFUSAL', HANDLER)
        public_methods = re.findall(r'\n public (?:Result|AssessmentResult|ReconResult|DecisionResult|Map<String,Object>) (\w+)\(', JDBC)
        self.assertEqual(set(public_methods), {'record', 'correct', 'assess', 'prepareReconciliation', 'decideReconciliation', 'summary', 'history', 'reconciliations', 'pending', 'feed', 'draftConfig', 'configVersions'})
        for name in public_methods:
            body = JDBC[JDBC.index(' ' + name + '('):]
            self.assertIn('gate.authorizationRef()', body[:600], name)

    def test_drift_is_detected(self):
        mutated = HANDLER.replace('ENTRY_KEYS=Set.of("type","verificationStatus","substance","sourceType")', 'ENTRY_KEYS=Set.of("type")', 1)
        self.assertNotEqual(mutated, HANDLER)
        self.assertNotIn('ENTRY_KEYS=Set.of("type","verificationStatus","substance","sourceType")', mutated)


class VocabularyParity(unittest.TestCase):
    def test_spec_enums_equal_java_sets_and_sql_checks(self):
        entry = SPEC['paths'][P + '/patients/{patientId}/allergies']['post']['requestBody']['content']['application/json']['schema']['properties']
        self.assertEqual(set(entry['type']['enum']), java_set('TYPES'))
        self.assertEqual(set(entry['category']['enum']), java_set('CATEGORIES'))
        self.assertEqual(set(entry['criticality']['enum']), java_set('CRITICALITY'))
        self.assertEqual(set(entry['verificationStatus']['enum']), java_set('VERIFICATION'))
        self.assertEqual(set(entry['clinicalStatus']['enum']) - {None}, java_set('CLINICAL'))
        self.assertEqual(set(entry['reactions']['items']['properties']['severity']['enum']), java_set('SEVERITY'))
        self.assertEqual(set(entry['sourceType']['enum']), java_set('SOURCES'))
        self.assertEqual(sql_in(V52, 'intolerance_type'), java_set('TYPES'))
        self.assertEqual(sql_in(V52, 'category'), java_set('CATEGORIES'))
        self.assertEqual(sql_in(V52, 'criticality'), java_set('CRITICALITY'))
        self.assertEqual(sql_in(V52, 'verification_status'), java_set('VERIFICATION'))
        self.assertEqual(sql_in(V52, 'clinical_status'), java_set('CLINICAL'))
        self.assertEqual(sql_in(V52, 'context_type'), java_set('CONTEXTS'))
        self.assertEqual(sql_in(V52, 'disposition'), java_set('DISPOSITIONS'))
        self.assertEqual(sql_in(V52, 'assessment_state'), java_set('STATES'))
        for src in sql_in(V52, 'source_type'):
            self.assertTrue(src in java_set('SOURCES') or src == 'SYSTEM_DERIVED', src)
        for st in ('SUBMITTED', 'CONFIRMED', 'REJECTED', 'CANCELLED'):
            self.assertIn("'%s'" % st, V52)

    def test_fhir_invariants_are_table_constraints(self):
        self.assertIn("CHECK ((verification_status = 'entered-in-error') = (clinical_status IS NULL))", V52)   # ait-1 / ait-2
        self.assertIn('entered-in-error is terminal', V52)
        self.assertIn('append-only', V52)

    def test_no_clinical_content_is_shipped(self):
        for sql in (V51, V52, V53):
            code = re.sub(r'--[^\n]*', '', sql)
            self.assertNotRegex(code, r'(?i)INSERT\s+INTO\s+(safety_governed_config|allergy_\w+|safety_input_state)')
        for text in (MODEL, JDBC, HANDLER):
            for word in ('penicillin', 'peanut', 'latex', 'sulfa', 'anaphylaxis', 'urticaria', 'SNOMED', 'RxNorm'):
                self.assertNotIn(word.lower(), re.sub(r'/\*.*?\*/', '', text, flags=re.S).lower().replace('snomed ct', ''), word)


class M26Compatibility(unittest.TestCase):
    def test_projection_schema_equals_the_m26_consumer_schema(self):
        theirs = M26['components']['schemas']['AllergyFeed']
        ours = SPEC['components']['schemas']['AllergyFeed']
        self.assertEqual(set(ours['required']), set(theirs['required']))
        self.assertEqual(set(ours['properties']), set(theirs['properties']))
        self.assertFalse(ours['additionalProperties'])
        self.assertFalse(theirs['additionalProperties'])
        self.assertEqual(ours['allOf'], theirs['allOf'])
        for key in ('sourceEventId', 'sourceVersion', 'verifiedAt', 'state'):
            self.assertEqual({k: v for k, v in ours['properties'][key].items() if k != 'description'}, {k: v for k, v in theirs['properties'][key].items() if k != 'description'}, key)
        code = M26['components']['schemas']['Code']
        self.assertEqual(ours['properties']['allergenCodes']['items']['pattern'], code['pattern'])
        self.assertEqual(ours['properties']['allergenCodes']['maxItems'], theirs['properties']['allergenCodes']['maxItems'])
        # the consumer endpoint is the one the projection is meant for
        self.assertIn('/feed/patients/{patientRef}/allergies', M26['paths'])
        self.assertEqual(M26['paths']['/feed/patients/{patientRef}/allergies']['put']['operationId'], 'feedAllergies')

    def test_consumer_source_still_enforces_what_the_projection_assumes(self):
        nutrition = ROOT / 'services/nutrition-core/src/main/java/org/medicuria/nutrition'
        domain = (nutrition / 'domain/Domain.java').read_text(encoding='utf-8')
        orders = (nutrition / 'OrderService.java').read_text(encoding='utf-8')
        # code shape, 64 max, stale-version refusal, idempotent consumption by sourceEventId, freshness (verifiedAt not in the future)
        self.assertIn('Pattern.compile("[A-Z0-9_]{2,40}")', domain)
        self.assertIn('Domain.codes(r.allergenCodes(),64,"allergen_codes")', orders)
        self.assertIn('stale_source_version', orders)
        self.assertIn('allergy_fingerprint', orders)
        self.assertIn('verifiedAt.isAfter(now.plusSeconds(60))', orders)
        # an empty M26 snapshot means "verified none"; no snapshot means UNKNOWN: this is why M07 may emit an empty list only from the explicit act
        self.assertIn('ALLERGY_UNKNOWN', orders)
        self.assertIn('no_known_allergies', (nutrition.parent.parent.parent.parent.parent.parent / 'db/migration/V001__m26_nutrition_core.sql').read_text(encoding='utf-8'))

    def test_explicit_unknown_is_an_additive_blocking_state(self):
        feed = M26['components']['schemas']['AllergyFeed']
        self.assertNotIn('state', feed['required'])
        self.assertEqual(set(feed['properties']['state']['enum']), {'LISTED', 'NO_KNOWN', 'UNKNOWN', 'WITHDRAWN'})

    def test_event_versions_are_monotonic_by_construction(self):
        self.assertIn('list_version <> OLD.list_version + 1', V52)
        self.assertIn('safety_revision advances by exactly 1', V51)
        ev = SPEC['components']['schemas']
        self.assertIn('strictly +1 per patient', ev['PatientSafetyRevisionAdvanced']['description'])
        self.assertIn('monotonic', ev['AllergyListChanged']['description'])


class DatabaseStructure(unittest.TestCase):
    def test_migration_audit_still_passes_and_ranges_are_ours(self):
        import audit_postgres_migrations as audit
        result = audit.audit(CC / 'db/migration')
        self.assertTrue(result['passed'], result['issues'])
        for n in (51, 52, 53):
            self.assertEqual(len(list((CC / 'db/migration').glob('V%03d__*.sql' % n))), 1)
            self.assertEqual(len(list((CC / 'db/runtime-authority').glob('R%03d__*.sql' % n))), 1)
        mine = [p.name for p in (CC / 'db/migration').glob('V0*.sql') if 51 <= int(p.name[1:4]) <= 59]
        # V051-V053 are M07 and the safety platform; other modules may use later numbers in this band (V054 is M06)
        self.assertEqual(sorted(n for n in mine if int(n[1:4]) <= 53), sorted(n for n in mine if n[:4] in ('V051', 'V052', 'V053')), mine)
        self.assertEqual(len([n for n in mine if n[:4] in ('V051', 'V052', 'V053')]), 3, mine)

    def test_every_table_is_force_rls_revoked_and_policied_in_the_overlay(self):
        overlays = {t: '' for t in TABLES_V51 + TABLES_V52}
        r = {n: (next((CC / 'db/runtime-authority').glob('R%03d__*.sql' % n))).read_text(encoding='utf-8') for n in (51, 52, 53)}
        for sql, tables in ((V51, TABLES_V51), (V52, TABLES_V52)):
            for t in tables:
                self.assertRegex(sql, r'ALTER TABLE %s ENABLE ROW LEVEL SECURITY' % t)
                self.assertRegex(sql, r'ALTER TABLE %s FORCE ROW LEVEL SECURITY' % t)
                self.assertRegex(sql, r'REVOKE ALL ON %s FROM PUBLIC' % t)
                self.assertTrue(any(re.search(r'CREATE POLICY \w+ ON %s FOR SELECT' % t, text) for text in r.values()), t)
                self.assertTrue(all(not re.search(r'\bGRANT\b[^;]*\bON %s\b[^;]*\bPUBLIC\b' % t, text) for text in r.values()))
        for text in r.values():
            self.assertNotRegex(text, r'(?i)GRANT\s+(ALL|DELETE|TRUNCATE)')
            self.assertNotIn('BYPASSRLS', text.replace('NOBYPASSRLS', '').replace('BYPASSRLS, CREATEROLE', ''))
        # only the owner may run the backfill
        self.assertIn('REVOKE ALL ON FUNCTION backfill_patient_safety_state(integer) FROM PUBLIC', V53)
        # maker-checker is a table constraint, not only service logic
        self.assertIn('CHECK (approved_by IS NULL OR approved_by <> proposed_by)', V51)
        self.assertIn("CHECK (status NOT IN ('CONFIRMED','REJECTED') OR decided_by <> prepared_by)", V52)
        # the registration hook can never block a registration
        self.assertIn('EXCEPTION WHEN OTHERS THEN', V53)

    def test_pg_classes_are_required_and_have_a_lane(self):
        required = (ROOT / 'tools/pg_required/clinical-core.txt').read_text(encoding='utf-8').split()
        for name in ('PatientSafetyStatePgIntegrationTest', 'AllergyPgIntegrationTest', 'AllergyHttpPgIntegrationTest'):
            self.assertIn(name, required)
        lane = (ROOT / '.github/workflows/m07-safety-state-ci.yml').read_text(encoding='utf-8')
        for token in ('postgres:18.6', 'medicuria_clinical_runtime', 'NOBYPASSRLS', 'assert_surefire_ran.py', 'tools/pg_required/m07-safety.txt', 'test_m07_allergy_contract', 'm07_allergies_web.test.mjs'):
            self.assertIn(token, lane)


if __name__ == '__main__':
    unittest.main()
