-- MEDICURIA V1331 - "Who read what of this patient" (V004, V1233): three more kinds, the medicines, the allergies and the nursing work of one patient.
-- Rows already written keep their kind. Grants are unchanged (R499). Apply before the clinical service of the same release; the earlier service keeps working.
BEGIN;
ALTER TABLE clinical_read_audit DROP CONSTRAINT clinical_read_audit_operation_check;
ALTER TABLE clinical_read_audit ADD CONSTRAINT clinical_read_audit_operation_check
 CHECK (operation IN ('patient:read','chart:read','chart_history:read','note:read','observation:read','diagnosis:read','lab_result:read','imaging_report:read',
  'medication:read','allergy:read','nursing:read'));
COMMIT;
