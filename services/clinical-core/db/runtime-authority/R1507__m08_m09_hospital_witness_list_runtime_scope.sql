-- MEDICURIA R1507 (runtime-authority overlay) - the hospital's own witness list (V1507) for medicuria_clinical_runtime. Apply straight AFTER V1507.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1507';
 END IF;
END $guard$;
CREATE POLICY medication_witness_lists_select ON medication_witness_lists FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY medication_witness_lists_insert ON medication_witness_lists FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON medication_witness_lists TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION medication_witness_words_default(),medication_witness_words_valid(text[]),medication_name_on_witness_list(uuid,uuid,text),medication_dose_on_witness_list(uuid,uuid) TO medicuria_clinical_runtime;
CREATE POLICY m08_witness_list_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='medication_witness_list' AND event_type='medication.witness_list.changed' AND aggregate_revision>=1
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
