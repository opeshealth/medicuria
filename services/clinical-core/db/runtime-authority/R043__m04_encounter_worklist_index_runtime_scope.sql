-- MEDICURIA R043 (runtime-authority overlay) - M04-S01 encounter worklist index. Apply after V043, only where the runtime role is provisioned.
-- Read: the caller's tenant and facility (a worklist spans patients), further filtered by the service to the caller's care scope.
-- Write: only inside a full case scope (tenant, facility, patient, encounter), the same scope the case aggregate transaction installs. No DELETE.
BEGIN;
GRANT SELECT,INSERT,UPDATE ON encounter_worklist_index TO medicuria_clinical_runtime;
CREATE POLICY m04_worklist_select ON encounter_worklist_index FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m04_worklist_insert ON encounter_worklist_index FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid AND encounter_id=NULLIF(current_setting('app.encounter_id',true),'')::uuid);
CREATE POLICY m04_worklist_update ON encounter_worklist_index FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid AND encounter_id=NULLIF(current_setting('app.encounter_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid AND encounter_id=NULLIF(current_setting('app.encounter_id',true),'')::uuid);
COMMIT;
