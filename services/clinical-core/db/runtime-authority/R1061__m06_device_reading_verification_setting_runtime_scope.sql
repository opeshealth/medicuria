-- MEDICURIA R1061 (runtime-authority overlay) - M06 device reading verification setting. Apply after V1061, only where the restricted runtime role exists.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1061';
 END IF;
END $guard$;
CREATE POLICY observation_device_verification_settings_select ON observation_device_verification_settings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY observation_device_verification_settings_insert ON observation_device_verification_settings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON observation_device_verification_settings TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION observation_device_verification_default() TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION observation_device_verification_required(uuid, uuid) TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION observation_quarantine_stamp_device_setting() TO medicuria_clinical_runtime;
CREATE POLICY m06_device_setting_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='observation_device_verification_setting' AND event_type='observation.device_verification_setting.changed' AND aggregate_revision>=1
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
