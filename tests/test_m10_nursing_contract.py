"""Handler<->contract parity for the M10 nursing HTTP adapter (GATED BUILD, Issue #71) plus the structural guarantees of the gated build.

The OpenAPI file is compared with NursingHttpHandler.java route by route and field by field; any drift in either direction fails.
Also checks that the build ships NO clinical content (no seed rows in the migrations) and keeps the module disabled by default.
"""
import json, re, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SPEC = json.loads((ROOT / 'contracts/openapi/medicuria-m10-nursing-v1.json').read_text(encoding='utf-8'))
JAVA = (ROOT / 'services/clinical-core/src/main/java/org/medicuria/nursing/NursingHttpHandler.java').read_text(encoding='utf-8')
GATE = (ROOT / 'services/clinical-core/src/main/java/org/medicuria/nursing/NursingModuleGate.java').read_text(encoding='utf-8')
BASE = '/api/v1/clinical/nursing'
SCOPE_FIELDS = {'tenantId', 'facilityId', 'actorId', 'status', 'source', 'recordedBy', 'createdBy', 'senderId'}


def java_routes():
    out = {}
    for method, path, kind in re.findall(r'r\("(GET|POST)","(.*?)","([a-zA-Z.]+)"\)', JAVA):
        norm = re.sub(r'\("\+U\+"\)|\(\[1-9\]\[0-9\]\{0,5\}\)', '{p}', path)
        out[kind] = (method, BASE + norm)
    return out


def java_fields(kind):
    block = re.search(r'case "%s"->(.*?)(?=\n\s*(?:case "|default->|// ----))' % re.escape(kind), JAVA, re.S)
    if not block:
        return None
    m = re.search(r'allow\(body,Set\.of\(([^)]*)\),Set\.of\(([^)]*)\)\)', block.group(1))
    if not m:
        return None
    names = lambda s: set(re.findall(r'"([A-Za-z]+)"', s))
    return names(m.group(1)), names(m.group(2))


class Parity(unittest.TestCase):
    def ops(self):
        for path, ops in SPEC['paths'].items():
            for method, op in ops.items():
                yield path, method, op

    def test_routes_equal(self):
        got = {op['x-kind']: (method.upper(), re.sub(r'\{[A-Za-z]+\}', '{p}', path)) for path, method, op in self.ops()}
        self.assertEqual(got, java_routes())
        self.assertEqual(len(got), 102)  # totals.staffOpenWork: the open work of a person who leaves; ward.entries: the saved wound, drip, falls and incident entries of a stay; V1240: planRule.settings, planRule.changeSettings; totals.staffTasks: the task counts of a staff file; ward.checksTogether and plan.listTogether: the reads of one list; V1209: eight dept.* routes; V1177: ownReport.settings, ownReport.changeSettings; V1175: hoDraft.get, hoDraft.save, hoDraft.clear; V1165/V1166: five routes of the nurse reports to the doctor; V1159: task.desk; V1158: task.createdByMe; V1153: reopen.settings, reopen.changeSettings; V1147: task.reopen; round 2 (drawn nurse screens) added 20 routes, among them task.rounds and effect.list; V496: task.createWard, task.accept, task.assignedByMe; V507: ward.checks, ward.addCheck, ward.entry, ward.settings, ward.changeSettings; V515: ho.listScoped, ho.submitWard, ho.ackWard, hoNote.list, hoNote.create, hoNote.ack, hoSettings.get, hoSettings.change; completed-read: task.completedByMe; V519: task.comments, task.addComment, task.stopRepeating

    def test_body_fields_equal_the_handler(self):
        checked = 0
        for path, method, op in self.ops():
            if 'requestBody' not in op:
                continue
            schema = op['requestBody']['content']['application/json']['schema']
            self.assertFalse(schema['additionalProperties'], path)
            required, props = set(schema['required']), set(schema['properties'])
            jf = java_fields(op['x-kind'])
            self.assertIsNotNone(jf, op['x-kind'])
            self.assertEqual((required, props - required), jf, op['x-kind'])
            self.assertFalse(SCOPE_FIELDS & props, 'no scope or provenance field may be accepted: ' + op['x-kind'])
            checked += 1
        self.assertEqual(checked, 56)  # V1240: planRule.changeSettings; V1209: six dept.* request bodies; V1177: ownReport.changeSettings; V1175: hoDraft.save, hoDraft.clear; V1165/V1166: report.create, report.changeSettings; V1153: reopen.changeSettings; V1147: task.reopen; round 2 (drawn nurse screens) added 10 request bodies; V507: ward.addCheck, ward.entry, ward.changeSettings; V515: ho.submitWard, ho.ackWard, hoNote.create, hoNote.ack, hoSettings.change; V519: task.addComment, task.stopRepeating

    def test_security_and_refusals_everywhere(self):
        for path, method, op in self.ops():
            self.assertEqual(op['security'], [{'bearerAuth': []}])
            for c in ('400', '401', '403', '404', '409', '503'):
                self.assertIn(c, op['responses'], (path, method, c))

    def test_content_schema_is_closed_and_terminology_is_by_reference(self):
        s = SPEC['components']['schemas']
        self.assertFalse(s['CarePlanContent']['additionalProperties'])
        self.assertFalse(s['Coding']['additionalProperties'])
        self.assertEqual(set(s['Coding']['properties']), {'system', 'code', 'display'})
        self.assertNotIn('enum', json.dumps(s['Coding']), 'no vocabulary may be embedded')
        self.assertNotIn('enum', json.dumps(s['CarePlanContent']), 'no vocabulary may be embedded')

    def test_drift_is_detected(self):
        global JAVA
        original = JAVA
        try:
            JAVA = original.replace('Set.of("commandId","expectedVersion","assigneeId")', 'Set.of("commandId","expectedVersion","assigneeId","x")', 1)
            self.assertNotEqual(JAVA, original)
            self.assertNotEqual(java_fields('task.assign'), ({'commandId', 'expectedVersion', 'assigneeId'}, set()))
            JAVA = original.replace('r("POST","/tasks/("+U+")/verify","task.verify"),', '', 1)
            self.assertNotEqual(java_routes(), {op['x-kind']: (m.upper(), re.sub(r'\{[A-Za-z]+\}', '{p}', p)) for p, ops in SPEC['paths'].items() for m, op in ops.items()})
        finally:
            JAVA = original


class GatedBuild(unittest.TestCase):
    def test_module_is_disabled_by_default_and_needs_both_settings(self):
        self.assertIn('MEDICURIA_M10_ENABLED', GATE)
        self.assertIn('MEDICURIA_M10_AUTHORIZATION_REF', GATE)
        self.assertIn('module_not_authorized', GATE)
        self.assertIn('"true".equals(env.apply(ENABLED_ENV))', GATE)
        # the gate is the first thing the handler evaluates, before routing, authentication or body reading
        self.assertLess(JAVA.index('gate.authorizationRef()'), JAVA.index('ROUTES)'))
        self.assertLess(JAVA.index('gate.authorizationRef()'), JAVA.index('bearer.admit'))

    def test_migrations_ship_no_clinical_content(self):
        mig = ROOT / 'services/clinical-core/db/migration'
        for f in sorted(mig.glob('V08[0-4]__m10_*.sql')):
            text = f.read_text(encoding='utf-8')
            self.assertNotRegex(text, r'(?im)^\s*INSERT\s+INTO', f.name)
            self.assertNotRegex(text, r'(?im)^\s*(GRANT|CREATE\s+POLICY)\b', f.name + ' must be authority-free')
            self.assertIn('FORCE ROW LEVEL SECURITY', text)
        for f in sorted((ROOT / 'services/clinical-core/db/runtime-authority').glob('R08[0-4]__m10_*.sql')):
            self.assertNotRegex(f.read_text(encoding='utf-8'), r'(?im)^\s*INSERT\s+INTO', f.name)

    def test_every_m10_table_has_force_rls(self):
        mig = ROOT / 'services/clinical-core/db/migration'
        text = ''.join(f.read_text(encoding='utf-8') for f in mig.glob('V08[0-4]__m10_*.sql'))
        tables = re.findall(r'CREATE TABLE (\w+)', text)
        self.assertEqual(len(tables), 7)
        for t in tables:
            self.assertIn('ALTER TABLE %s FORCE ROW LEVEL SECURITY' % t, text)


if __name__ == '__main__':
    unittest.main()
