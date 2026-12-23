-- MEDICURIA R1241 (runtime-authority overlay) - the death mark of a patient (V1241). Apply after V1241, only where the restricted runtime role exists.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1241';
 END IF;
END $guard$;
CREATE POLICY patient_death_marks_select ON patient_death_marks FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY patient_death_marks_insert ON patient_death_marks FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON patient_death_marks TO medicuria_clinical_runtime;
CREATE POLICY m01_death_mark_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='patient_death' AND event_type IN ('patient.death_marked','patient.death_mark_corrected') AND aggregate_revision>=1
  AND delivered_at IS NULL AND delivery_attempts=0);
GRANT EXECUTE ON FUNCTION patient_is_deceased(uuid,uuid), patient_mark_deceased(uuid,uuid,uuid,text,uuid,timestamptz,uuid) TO medicuria_clinical_runtime;
COMMIT;
