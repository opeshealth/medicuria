"""Handler<->contract parity for the M01 patient registry HTTP adapter (MEGA-600 M01-25)."""
import json, re, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
SPEC = json.loads((ROOT / 'contracts/openapi/medicuria-m01-patient-registry-v1.json').read_text(encoding='utf-8'))
JAVA = (ROOT / 'services/clinical-core/src/main/java/org/medicuria/registration/PatientRegistryHttpHandler.java').read_text(encoding='utf-8')

BASE = '/api/v1/clinical/patients'
HANDLER_ROUTES = {
    ('POST', BASE), ('GET', BASE), ('GET', BASE + '/{id}'),
    ('POST', BASE + '/{id}/demographics'), ('POST', BASE + '/{id}/identity-verification'),
    ('POST', BASE + '/merge-requests'), ('POST', BASE + '/merge-requests/{id}/decision'),
    ('GET', BASE + '/{id}/duplicate-candidates'), ('GET', BASE + '/{id}/change-history'),
    ('POST', BASE + '/unmerge-requests'), ('POST', BASE + '/unmerge-requests/{id}/decision'),
    ('GET', BASE + '/{id}/lineage'), ('GET', BASE + '/merge-queue'), ('GET', BASE + '/names'),
    ('GET', BASE + '/identity-proof-settings'), ('POST', BASE + '/identity-proof-settings'),
    ('GET', BASE + '/{id}/unmerge-preview'), ('GET', BASE + '/reversal-items'), ('GET', BASE + '/provisional-worklist'), ('POST', BASE + '/provisional-worklist'),
    ('POST', BASE + '/reversal-items/{id}/proposal'), ('POST', BASE + '/reversal-items/{id}/decision'),
    ('GET', BASE + '/{id}/death-mark'), ('POST', BASE + '/{id}/death-mark'),  # V1241
    ('POST', BASE + '/{id}/identity-proofs'), ('POST', BASE + '/{id}/provisional-reason'), ('GET', BASE + '/counts'),
    ('GET', BASE + '/reception-settings'), ('POST', BASE + '/reception-settings'),  # V1148 reception desk settings
    ('GET', BASE + '/reception-day-plan'), ('POST', BASE + '/reception-day-plan'),  # V1156 My workday steps
}
ALLOW = {
    'registerPatientProvisional': {'commandId', 'legalName', 'dateOfBirth', 'estimatedAgeYears', 'birthInformation', 'language', 'duplicateReviewCleared', 'administrativeSex',
                                   'identityDocumentType', 'identityDocumentNumber', 'identityDocumentIssuer', 'identityDocumentLater'},
    'changePatientDemographics': {'commandId', 'expectedRevision', 'correction', 'reasonCode', 'legalName', 'dateOfBirth', 'estimatedAgeYears', 'birthInformation', 'language', 'administrativeSex'},
    'verifyPatientIdentity': {'commandId', 'expectedRevision', 'evidenceRef'},
    'requestPatientMerge': {'commandId', 'sourcePatientId', 'targetPatientId', 'evidenceRef'},
    'decidePatientMerge': {'commandId', 'approve', 'reasonCode', 'openWorkSeen'},  # the approver saw the work still open on the closed record
    'requestPatientUnmerge': {'commandId', 'sourcePatientId', 'evidenceRef', 'impactDigest'},
    'decidePatientUnmerge': {'commandId', 'approve', 'reasonCode', 'impactDigest'},
    'proposeReversalAttribution': {'commandId', 'expectedVersion', 'patientId', 'evidenceRef'},
    'decideReversalAttribution': {'commandId', 'expectedVersion', 'approve', 'reasonCode'},
    'issuePatientIdentityProof': {'commandId', 'purpose', 'evidenceKind', 'evidenceRef', 'legalName', 'dateOfBirth', 'identifierCode', 'identifierValue', 'guardianRelation', 'documentType'},
    'changeIdentityProofSettings': {'commandId', 'expectedVersion', 'verifiedDays', 'provisionalDays', 'presentMinutes', 'intakeMinutes', 'verifiedPurposes', 'evidenceKinds', 'documentTypes', 'registrarMayProve', 'reasonCode'},
    'listUnidentifiedEmergencyPatients': {'commandId'},
    'recordProvisionalReason': {'commandId', 'reason', 'motherPatientId', 'noteRef'},
    'changeReceptionSettings': {'commandId', 'expectedVersion', 'pointBlocks', 'pointFloors', 'pointDepartments', 'defaultRegistrationLanguage', 'stockRequestsScreen', 'frenchWording', 'unsavedChangesWarning', 'displayLocaleFr', 'displayLocaleEn', 'reasonCode',
                                'noAnswerButton', 'panelVisitType', 'emergencyMark', 'reviewQuestionRow', 'phonePointPicker', 'teamView', 'consentRemindersOnTasks', 'defaultTaskWard', 'defaultTaskKind',
                                'recordsOfficeRole', 'appointmentPreparationFr', 'appointmentPreparationEn', 'dayPlan', 'workdayGateScan', 'installationType',  # V1156
                                'identityDocumentType',  # V1215
                                'patientNumberPrefix', 'patientNumberDigits',  # V1380
                                'patientSearchesPerMinute'},  # V1387
    'markReceptionDayStepDone': {'commandId', 'stepTime'},
    'changeDeathMark': {'commandId', 'expectedRevision', 'deceased', 'reason', 'occurredAt'},
}

def contract_routes():
    out = set()
    for path, ops in SPEC['paths'].items():
        norm = re.sub(r'\{[A-Za-z]+\}', '{id}', path)
        for method in ops:
            out.add((method.upper(), norm))
    return out

def handler_allow_lists():
    """Every allow(body,"a","b",...) call in the handler, as a set of frozensets."""
    return {frozenset(re.findall(r'"([A-Za-z]+)"', m.group(1))) for m in re.finditer(r'allow\(body,([^)]*)\)', JAVA)}

class Parity(unittest.TestCase):
    def test_one_reception_value_can_be_changed_alone(self):
        schema = SPEC['paths'][BASE + '/reception-settings']['post']['requestBody']['content']['application/json']['schema']
        self.assertEqual({'commandId', 'expectedVersion', 'reasonCode'}, set(schema['required']))
        for name in ('pointBlocks', 'pointFloors', 'pointDepartments', 'defaultRegistrationLanguage'):
            self.assertIn(f'body.containsKey("{name}")?text(body,"{name}",true):null', JAVA)
    def test_contract_paths_equal_handler_routes(self):
        self.assertEqual(contract_routes(), HANDLER_ROUTES)
        for seg in ('merge-requests', 'decision', 'demographics', 'identity-verification'):
            self.assertIn(seg, JAVA)
    def test_request_bodies_equal_the_handler_allow_lists(self):
        in_contract = {}
        for ops in SPEC['paths'].values():
            for op in ops.values():
                if 'requestBody' in op:
                    in_contract[op['operationId']] = set(op['requestBody']['content']['application/json']['schema']['properties'])
        self.assertEqual(in_contract, ALLOW)
        self.assertEqual(handler_allow_lists(), {frozenset(v) for v in ALLOW.values()})
    def test_security_and_no_client_scope(self):
        for path, ops in SPEC['paths'].items():
            for m, op in ops.items():
                self.assertEqual(op['security'], [{'bearerAuth': []}])
                for c in ('401', '403', '404', '503'):
                    self.assertIn(c, op['responses'], (path, m, c))
                if 'requestBody' in op:
                    schema = op['requestBody']['content']['application/json']['schema']
                    self.assertFalse(schema['additionalProperties'])
                    self.assertFalse({'tenantId', 'facilityId', 'actorId', 'role', 'capabilities'} & set(schema['properties']))
    def test_administrative_sex_is_male_or_female_only(self):
        """Owner decision 2026-12-13: two sexes. Null means not recorded; no other, unknown or intersex value."""
        DRAFT = (ROOT / 'services/clinical-core/src/main/java/org/medicuria/registration/RegistrationDraft.java').read_text(encoding='utf-8')
        for op_id in ('registerPatientProvisional', 'changePatientDemographics'):
            op = next(o for ops in SPEC['paths'].values() for o in ops.values() if o.get('operationId') == op_id)
            sex = op['requestBody']['content']['application/json']['schema']['properties']['administrativeSex']
            self.assertEqual(sex['enum'], ['male', 'female', None], op_id)
        register = SPEC['paths'][BASE]['post']['responses']
        self.assertIn('administrative_sex_required', register['422']['description'])
        self.assertIn('MALE("male","M"), FEMALE("female","F");', DRAFT)
        for word in ('OTHER(', 'UNKNOWN(', 'INTERSEX'):
            self.assertNotIn(word, DRAFT.split('public enum AdministrativeSex')[1].split('public static')[0])
        self.assertIn('case SEX_REQUIRED->send(x,422,ClinicalResponse.problem(422,"administrative_sex_required")', JAVA)

    def test_identity_document_type_is_compulsory_with_named_exemptions(self):
        """Owner decision 2026-12-22. The exemptions of the contract are those of the service; emergency intake never passes through this rule."""
        base = ROOT / 'services/clinical-core/src/main/java/org/medicuria'
        rule = (base / 'registration/RegistrationIdentityDocument.java').read_text(encoding='utf-8')
        op = SPEC['paths'][BASE]['post']
        later = op['requestBody']['content']['application/json']['schema']['properties']['identityDocumentLater']['enum']
        self.assertEqual({x for x in later if x}, set(re.findall(r'"([A-Z_]+)"', rule.split('LATER=Set.of(')[1].split(')')[0])))
        self.assertIn('identity_document_required', op['responses']['422']['description'])
        self.assertIn('case IDENTITY_DOCUMENT_REQUIRED->send(x,422,ClinicalResponse.problem(422,"identity_document_required")', JAVA)
        self.assertNotIn('RegistrationIdentityDocument', (base / 'triage/EmergencyIntakeService.java').read_text(encoding='utf-8'))

    def test_handler_drift_is_detected(self):
        mutated = JAVA.replace('"evidenceRef");', '"evidenceRef","extra");', 1)
        self.assertNotEqual(mutated, JAVA)
        drifted = {frozenset(re.findall(r'"([A-Za-z]+)"', m.group(1))) for m in re.finditer(r'allow\(body,([^)]*)\)', mutated)}
        self.assertNotEqual(drifted, {frozenset(v) for v in ALLOW.values()})

if __name__ == '__main__':
    unittest.main()
