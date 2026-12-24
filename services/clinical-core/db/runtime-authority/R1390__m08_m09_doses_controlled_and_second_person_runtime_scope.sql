-- MEDICURIA R1390 (runtime-authority overlay) - doses on the ward (V1390) for medicuria_clinical_runtime. Apply straight AFTER V1390.
-- The closing of a missed dose is read for the facility and added only in the name of the signed-in person; nothing is changed or removed.
-- A use of work by job may now name another person, in one narrow case: a witness, with the hash of the PIN proof. The guard of V1390 checks the setting again.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1390';
 END IF;
END $guard$;
CREATE POLICY m08_dose_replacement_select ON medication_order_dose_replacements FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m08_dose_replacement_insert ON medication_order_dose_replacements FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND replaced_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON medication_order_dose_replacements TO medicuria_clinical_runtime;
CREATE POLICY m05_job_use_witness_insert ON professional_authority_job_uses FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND witness_proof_hash IS NOT NULL AND operation='medication.witness' AND practitioner_id<>NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT EXECUTE ON FUNCTION medication_dose_is_late(uuid,timestamptz,timestamptz),medication_dose_given_at(uuid,uuid),medication_dose_given_late(uuid,uuid),medication_order_given_late_at(uuid,uuid),medication_controlled_names(),medication_name_is_controlled(text),
 medication_dose_is_controlled(uuid,uuid),professional_authority_witness_by_job(uuid,uuid,uuid,text[]) TO medicuria_clinical_runtime;
COMMIT;
