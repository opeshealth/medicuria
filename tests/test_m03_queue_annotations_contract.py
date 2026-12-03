"""M03 queue annotations: OpenAPI <-> Java route and member parity, and the guarantee that the pinned eight-view worklist is untouched.
Static; behaviour is covered by TriageSyntheticFlowPgIntegrationTest."""
import pathlib, re, unittest, yaml
ROOT = pathlib.Path(__file__).resolve().parents[1]
API = ROOT / 'contracts/openapi/medicuria-m03-queue-annotations-v1.yaml'
PINNED = ROOT / 'contracts/openapi/medicuria-m03-triage-restricted-v1.yaml'
TRIAGE = ROOT / 'services/clinical-core/src/main/java/org/medicuria/triage'
HANDLER = (TRIAGE / 'TriageQueueAnnotationHttpHandler.java').read_text()


class QueueAnnotationContract(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d = yaml.safe_load(API.read_text())

    def test_paths_post_only_bearer_and_handler_routes(self):
        d = self.d
        base = '/api/v1/triage/patients/{patientId}/'
        self.assertEqual(set(d['paths']), {base + 'queue-annotations', base + 'overdue-reassessments'})
        for verbs in d['paths'].values():
            self.assertEqual(list(verbs), ['post'])
            self.assertEqual(verbs['post']['security'], [{'bearerAuth': []}])
        self.assertIn('(queue-annotations|overdue-reassessments)', HANDLER)

    def test_schemas_closed_and_no_scope_members(self):
        s = self.d['components']['schemas']
        for k in ('AnnotationRequest', 'AnnotationResult', 'QueueAnnotation'):
            self.assertFalse(s[k]['additionalProperties'], k)
        self.assertEqual(list(s['AnnotationRequest']['properties']), ['caseIds'])
        self.assertEqual(s['AnnotationRequest']['properties']['caseIds']['maxItems'], 50)
        for forbidden in ('tenantId', 'facilityId', 'actorId', 'patientId'):
            self.assertNotIn(forbidden, s['QueueAnnotation']['properties'])
            self.assertNotIn(forbidden, s['AnnotationRequest']['properties'])

    def test_handler_json_members_match_schema(self):
        s = self.d['components']['schemas']
        members = list(s['QueueAnnotation']['properties']) + list(s['AnnotationResult']['properties']) + list(s['QueueAnnotation']['properties']['priority']['properties'])
        for f in members:
            self.assertIn('\\"%s\\"' % f, HANDLER, f)

    def test_eight_view_worklist_contract_is_unchanged(self):
        d = yaml.safe_load(PINNED.read_text())
        s = d['components']['schemas']['TriageCaseSummary']
        self.assertEqual(list(s['properties']), ['caseId', 'stage', 'revision', 'station', 'assignee', 'arrivedAt', 'paused', 'safetyHold', 'manualEscalation'])
        wl = (TRIAGE / 'TriageWorklistHttpHandler.java').read_text()
        self.assertEqual(len(re.findall(r'"[A-Z_]+"', re.search(r'VIEWS=Set\.of\((.*?)\);', wl, re.S).group(1))), 8)
        self.assertNotIn('priority', wl.split('private static String result')[1].split('private static void fail')[0].lower())

    def test_no_threshold_or_scale_in_source(self):
        self.assertNotRegex(HANDLER, r'(?i)"(red|orange|yellow|green|blue|immediate|emergent|urgent)"')


if __name__ == '__main__':
    unittest.main()
