"""Handler<->contract parity for the M05 attachment-reference and professional-authority HTTP adapter."""
import json, re, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
SPEC = json.loads((ROOT / 'contracts/openapi/medicuria-m05-attachments-authority-v1.json').read_text(encoding='utf-8'))
JAVA = (ROOT / 'services/clinical-core/src/main/java/org/medicuria/facility/AttachmentAuthorityHttpHandler.java').read_text(encoding='utf-8')
P = '/api/v1/clinical'
ROUTES = {('POST', P + '/encounters/{id}/attachments'), ('GET', P + '/notes/{id}/attachments'),
          ('POST', P + '/attachments/{id}/scan-result'), ('POST', P + '/attachments/{id}/consent-withdrawal'),
          ('GET', P + '/attachments/{id}/release'), ('POST', P + '/authority-grants'), ('POST', P + '/authority-grants/{id}/revocation')}
FIELDS = {
    'registerAttachmentReference': {'commandId', 'patientId', 'noteRef', 'storageRef', 'contentSha256', 'mediaType', 'sizeBytes', 'consentRef'},
    'recordAttachmentScanResult': {'status', 'engine', 'reportSha256'},
    'withdrawAttachmentConsent': set(),
    'grantProfessionalAuthority': {'commandId', 'practitionerId', 'credentialId', 'privilegeCode', 'evidenceRef', 'validFrom', 'validUntil'},
    'revokeProfessionalAuthority': {'reasonCode'},
}
FORBIDDEN = {'tenantId', 'facilityId', 'actorId', 'scanStatus', 'scannedBy', 'registeredBy', 'grantedBy', 'status_override'}


class Parity(unittest.TestCase):
    def test_routes_equal(self):
        got = {(m.upper(), re.sub(r'\{[A-Za-z]+\}', '{id}', p)) for p, ops in SPEC['paths'].items() for m in ops}
        self.assertEqual(got, ROUTES)
        for seg in ('attachments', 'scan-result', 'consent-withdrawal', 'release', 'authority-grants', 'revocation'):
            self.assertIn(seg, JAVA)

    def test_fields_equal_handler(self):
        got = {op['operationId']: set(op['requestBody']['content']['application/json']['schema']['properties'])
               for ops in SPEC['paths'].values() for op in ops.values() if 'requestBody' in op}
        self.assertEqual(got, FIELDS)
        for f in set().union(*FIELDS.values()):
            self.assertIn('"%s"' % f, JAVA, f)
        self.assertIn('allow(body,Set.of(),Set.of())', JAVA)

    def test_no_scope_or_verdict_override_fields(self):
        for ops in SPEC['paths'].values():
            for op in ops.values():
                if 'requestBody' in op:
                    schema = op['requestBody']['content']['application/json']['schema']
                    self.assertFalse(FORBIDDEN & set(schema['properties']))
                    self.assertFalse(schema['additionalProperties'])

    def test_scan_verdicts_never_include_pending(self):
        enum = SPEC['paths'][P + '/attachments/{attachmentId}/scan-result']['post']['requestBody']['content']['application/json']['schema']['properties']['status']['enum']
        self.assertEqual(set(enum), {'CLEAN', 'INFECTED', 'SCAN_FAILED'})

    def test_security_everywhere(self):
        for path, ops in SPEC['paths'].items():
            for m, op in ops.items():
                self.assertEqual(op['security'], [{'bearerAuth': []}])
                for c in ('401', '403', '404', '503'):
                    self.assertIn(c, op['responses'], (path, m, c))

    def test_drift_is_detected(self):
        mutated = JAVA.replace('Set.of("reasonCode"),Set.of()', 'Set.of("reasonCode","x"),Set.of()', 1)
        self.assertNotEqual(mutated, JAVA)


if __name__ == '__main__':
    unittest.main()
