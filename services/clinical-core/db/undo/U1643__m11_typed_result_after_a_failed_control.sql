-- MEDICURIA U1643 - takes V1643 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It stops when the hospital uses the choice: a saved choice other than the default, or a result that carries the rule or its reason, would lose its
-- meaning (the reason is part of the record of that result). The analyser named at an entry is lost with the column; it was not kept before V1643.
-- The migrator's list (medicuria_migrator.applied) still names V1643 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE lab_settings_versions, lab_results, lab_result_verifications IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM lab_settings_versions WHERE manual_entry_when_qc_failed <> 'REASON_AND_SECOND_PERSON')
  OR EXISTS (SELECT 1 FROM lab_results WHERE manual_qc_setting IS NOT NULL) THEN
  RAISE EXCEPTION 'the hospital uses the choice of V1643: keep V1643';
 END IF;
END $u$;
-- The list of V1590 again, without the line of V1643.
CREATE OR REPLACE FUNCTION clinical_second_person_flags() RETURNS TABLE (flag_key text, table_name text, column_name text, loose boolean, default_value boolean) LANGUAGE sql STABLE AS $p$
 VALUES ('orderFlow.triageSecondCheck'::text, 'clinical_order_flow_settings'::text, 'triage_priority_second_check'::text, false, false),
  ('observation.device_verification.second_person', 'observation_device_verification_approval_mode', 'second_person', false, false),
  ('m10.carePlan.secondPerson', 'nursing_care_plan_settings', 'second_person', false, false),
  ('m12.workflow.riskyScreeningSecondPerson', 'imaging_settings', 'risky_screening_second_person', false, false),
  ('maternity.newborn.confirm_single_person_allowed', 'maternity_newborn_settings', 'single_person_allowed', true, maternity_default_newborn_single_person()),
  ('m01.identityProof.registrarMayProve', 'patient_identity_proof_settings', 'registrar_may_prove', true, true),
  ('lab.analyserSecondPerson', 'lab_settings_versions', 'analyser_second_person', false, true),
  ('lab.outsideLabSecondPerson', 'lab_settings_versions', 'outside_lab_second_person', false, true),
  ('lab.paperRequestCallSecondPerson', 'lab_settings_versions', 'paper_call_second_person', false, false),
  ('lab.ownResultValidationAllowed', 'lab_settings_versions', 'own_result_validation_allowed', true, false),
  ('lab.managerMayApproveOwnProposal', 'lab_settings_versions', 'self_review_allowed', true, true),
  ('lab.retireSecondPerson', 'lab_settings_versions', 'retire_second_person', false, true),
  ('lab.samePersonMayReceive', 'lab_settings_versions', 'same_person_receipt_allowed', true, true),
  ('lab.qcStopOnFail', 'lab_settings_versions', 'qc_stop_on_fail', false, true),
  ('lab.emptyResultLinesAllowed', 'lab_settings_versions', 'empty_lines_allowed', true, true),
  ('lab.criticalPhoneAcknowledgement', 'lab_settings_versions', 'phone_acknowledgement', true, true),
  ('m08.manager.mayValidate', 'lab_settings_versions', 'manager_may_validate', true, true)
$p$;
ALTER FUNCTION clinical_second_person_flags() SET search_path = public, pg_temp;
DROP TRIGGER lab_result_verifications_manual_qc ON lab_result_verifications;
DROP FUNCTION lab_result_verifications_manual_qc();
DROP TRIGGER lab_results_manual_qc_stamp ON lab_results;
DROP FUNCTION lab_results_manual_qc_stamp();
ALTER TABLE lab_results DROP CONSTRAINT lab_results_manual_qc_second_person, DROP CONSTRAINT lab_results_manual_qc_reason, DROP CONSTRAINT lab_results_manual_qc_shape;
DROP FUNCTION lab_failed_control_analyzer(uuid,uuid,text);
DROP INDEX lab_analyser_messages_analyzer_test_idx;
DROP INDEX lab_results_analyzer_test_idx;
ALTER TABLE lab_results DROP COLUMN analyzer_code, DROP COLUMN manual_qc_analyzer_code, DROP COLUMN manual_qc_setting, DROP COLUMN manual_qc_reason;
DROP FUNCTION lab_manual_entry_when_qc_failed(uuid,uuid);
ALTER TABLE lab_settings_versions DROP CONSTRAINT lab_settings_versions_manual_entry_qc_free;
ALTER TABLE lab_settings_versions DROP COLUMN manual_entry_when_qc_failed, DROP COLUMN manual_entry_qc_free;
COMMIT;
