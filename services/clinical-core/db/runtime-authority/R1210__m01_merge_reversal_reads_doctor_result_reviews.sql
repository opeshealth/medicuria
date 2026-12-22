-- MEDICURIA R1210 (runtime-authority overlay) - M01 merge reversal lists the doctors' result reviews (V1172) of the patient being separated.
-- R1172 shows a doctor only their own reviews. A reversal must count every doctor's, or it would leave some out without saying so. This read-only
-- policy opens the rows of one patient of the caller's facility, and only while PatientMergeReversal has named that patient in
-- app.merge_reversal_patient_id, which it does after checking the merge permission, inside its own transaction. Apply AFTER R1172.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1210';
 END IF;
END $guard$;
DROP POLICY IF EXISTS doctor_result_reviews_merge_reversal_select ON doctor_result_reviews;
CREATE POLICY doctor_result_reviews_merge_reversal_select ON doctor_result_reviews FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.merge_reversal_patient_id',true),'')::uuid);
COMMIT;
