-- MEDICURIA R1702 (runtime-authority overlay) - limits of the antenatal tests (V1702): least-privilege grants and scoped policies for
-- medicuria_clinical_runtime. Apply straight after V1702, before the service records a visit. SELECT and INSERT only. Safe to apply again.
BEGIN;
DO $guard$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1702';
 END IF;
END $guard$;
DROP POLICY IF EXISTS m10_maternity_antenatal_test_settings_select ON maternity_antenatal_test_settings;
CREATE POLICY m10_maternity_antenatal_test_settings_select ON maternity_antenatal_test_settings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
DROP POLICY IF EXISTS m10_maternity_antenatal_test_settings_insert ON maternity_antenatal_test_settings;
CREATE POLICY m10_maternity_antenatal_test_settings_insert ON maternity_antenatal_test_settings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT, INSERT ON maternity_antenatal_test_settings TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION maternity_default_haemoglobin_low_g_l() TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION maternity_default_haemoglobin_low_second_trimester_g_l() TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION maternity_default_urine_protein_from() TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION maternity_antenatal_test_settings_current(uuid,uuid) TO medicuria_clinical_runtime;
DROP POLICY IF EXISTS m10_maternity_v1702_outbox_insert ON clinical_outbox;
CREATE POLICY m10_maternity_v1702_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='maternity_antenatal_test_settings' AND event_type='nursing_maternity.antenatal_test_settings_changed'
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
