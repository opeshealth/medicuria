-- MEDICURIA R1156 (runtime-authority overlay) - M01 reception settings (new columns) and the My workday step records (V1156). Apply after
-- V1156, only where the restricted runtime role exists. The row policies of R1148 already cover the new settings columns. A person reads and
-- adds only their OWN day steps, in their own tenant and facility; nobody may change or remove one. The outbox policy is limited to this event.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1156';
 END IF;
END $guard$;
DROP POLICY IF EXISTS m01_recday_select ON patient_reception_day_steps;
DROP POLICY IF EXISTS m01_recday_insert ON patient_reception_day_steps;
DROP POLICY IF EXISTS m01_recday_outbox_insert ON clinical_outbox;
CREATE POLICY m01_recday_select ON patient_reception_day_steps FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m01_recday_insert ON patient_reception_day_steps FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m01_recday_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='reception_day_step' AND event_type='facility.reception_day_step.done' AND delivered_at IS NULL AND delivery_attempts=0);
GRANT SELECT,INSERT ON patient_reception_settings TO medicuria_clinical_runtime;
GRANT SELECT,INSERT ON patient_reception_day_steps TO medicuria_clinical_runtime;
COMMIT;
