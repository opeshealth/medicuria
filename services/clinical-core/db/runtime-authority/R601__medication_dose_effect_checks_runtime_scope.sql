-- MEDICURIA R601 (runtime-authority overlay) - effect checks after a dose (V601): read and append only, own facility,
-- the checker is the signed-in actor. No UPDATE or DELETE grant (append-only).
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R601';
 END IF;
END $guard$;
CREATE POLICY m10_effect_select ON medication_dose_effect_checks FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_effect_insert ON medication_dose_effect_checks FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND checked_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON medication_dose_effect_checks TO medicuria_clinical_runtime;
CREATE POLICY m10_effect_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='medication_effect_check' AND event_type='nursing_effect.checked'
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
