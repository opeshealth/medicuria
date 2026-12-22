-- MEDICURIA R1219 (runtime-authority overlay) - the doctor finishes alone (V1219) for medicuria_clinical_runtime. Apply AFTER V1219.
-- 1. The signing function is executable by the runtime role. 2. The R103 verify policy lets the author verify their own imaging report while the
--    hospital rule imaging.report_second_reader is off; the verifier recorded is still always the signed-in person.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1219';
 END IF;
END $guard$;
GRANT EXECUTE ON FUNCTION professional_signature_by_job(uuid,uuid,uuid,text[]) TO medicuria_clinical_runtime;
DROP POLICY m12_rpt_verify ON imaging_report_versions;
CREATE POLICY m12_rpt_verify ON imaging_report_versions FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='SUBMITTED' AND (author_id<>NULLIF(current_setting('app.actor_id',true),'')::uuid
   OR NOT clinical_workflow_rule_on(tenant_id,facility_id,'imaging.report_second_reader')))
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND (author_id<>NULLIF(current_setting('app.actor_id',true),'')::uuid
   OR NOT clinical_workflow_rule_on(tenant_id,facility_id,'imaging.report_second_reader')) AND ((status='VERIFIED' AND verified_by=NULLIF(current_setting('app.actor_id',true),'')::uuid) OR (status='RETURNED' AND returned_by=NULLIF(current_setting('app.actor_id',true),'')::uuid)));
COMMIT;
