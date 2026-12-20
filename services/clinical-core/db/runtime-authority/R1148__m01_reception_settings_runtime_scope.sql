-- MEDICURIA R1148 (runtime-authority overlay) - M01 reception settings. Apply after V1148, only where the restricted runtime role exists.
-- Same shape as the identity proof settings policies (R172): own tenant and facility; a new version is written as its author; the outbox
-- event is undelivered and limited to this one event type.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1148';
 END IF;
END $guard$;
DROP POLICY IF EXISTS m01_recset_select ON patient_reception_settings;
DROP POLICY IF EXISTS m01_recset_insert ON patient_reception_settings;
DROP POLICY IF EXISTS m01_recset_outbox_insert ON clinical_outbox;
CREATE POLICY m01_recset_select ON patient_reception_settings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m01_recset_insert ON patient_reception_settings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m01_recset_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='reception_settings' AND aggregate_id=facility_id AND event_type='facility.reception_settings.changed' AND delivered_at IS NULL AND delivery_attempts=0);
GRANT SELECT,INSERT ON patient_reception_settings TO medicuria_clinical_runtime;
COMMIT;
