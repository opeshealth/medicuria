-- MEDICURIA R1176 (runtime-authority overlay) - M04 doctor rounds (V1176). Apply after V1176 and R043. SELECT and INSERT only: append-only.
-- encounter_worklist_index.proposed_bed_id needs nothing here: R043 grants the whole table under its scoped policies.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1176';
 END IF;
END $guard$;
CREATE POLICY ward_doctor_rounds_select ON ward_doctor_rounds FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY ward_doctor_rounds_insert ON ward_doctor_rounds FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m04_doctor_round_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='ward_doctor_round' AND event_type='ward.doctor_round_recorded' AND delivered_at IS NULL AND delivery_attempts=0);
GRANT SELECT,INSERT ON ward_doctor_rounds TO medicuria_clinical_runtime;
COMMIT;
