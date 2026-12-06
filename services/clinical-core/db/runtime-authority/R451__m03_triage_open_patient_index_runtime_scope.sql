-- MEDICURIA R451 (runtime-authority overlay) - M03 triage open-patient index. Apply after V451, only where the runtime role is provisioned.
-- Read: the caller's tenant and facility only (the list asks "which patients may have open work here"; it discloses nothing the facility scope does not already hold).
-- Write and delete: only inside a full patient scope, the scope the case transaction installs, so one patient's row is never touched from another patient's scope.
BEGIN;
GRANT SELECT,INSERT,UPDATE,DELETE ON medicuria_triage_open_patients TO medicuria_clinical_runtime;
CREATE POLICY m03_open_patients_select ON medicuria_triage_open_patients FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m03_open_patients_insert ON medicuria_triage_open_patients FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid);
CREATE POLICY m03_open_patients_update ON medicuria_triage_open_patients FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid);
CREATE POLICY m03_open_patients_delete ON medicuria_triage_open_patients FOR DELETE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid);
COMMIT;
