-- MEDICURIA R218 (runtime-authority overlay) - M05 note signature worklist index. Apply after V218, only where the runtime role is provisioned.
-- Read: the caller's tenant and facility; the service further filters to the caller as awaiting_actor and to the caller's care scope.
-- Write: only inside a full case scope (tenant, facility, patient, encounter), the scope the case aggregate transaction installs. No DELETE.
BEGIN;
GRANT SELECT,INSERT,UPDATE ON note_signature_worklist_index TO medicuria_clinical_runtime;
CREATE POLICY m05_signature_worklist_select ON note_signature_worklist_index FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m05_signature_worklist_insert ON note_signature_worklist_index FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid AND encounter_id=NULLIF(current_setting('app.encounter_id',true),'')::uuid);
CREATE POLICY m05_signature_worklist_update ON note_signature_worklist_index FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid AND encounter_id=NULLIF(current_setting('app.encounter_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid AND encounter_id=NULLIF(current_setting('app.encounter_id',true),'')::uuid);
COMMIT;
