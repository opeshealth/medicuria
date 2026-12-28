-- MEDICURIA R1622 (runtime-authority overlay) - the settings of the nurse's report form (V1166) can be saved again. R1177 gave another settings event the
-- policy name of R1166, so the outbox refused this one and every save was answered 403. Same condition as R1166, under a name of its own.
-- Safe to apply again.
BEGIN;
DO $guard$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1622';
 END IF;
END $guard$;
DROP POLICY IF EXISTS m10_nurse_report_settings_outbox_insert ON clinical_outbox;
CREATE POLICY m10_nurse_report_settings_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='nurse_doctor_report_settings' AND aggregate_id=facility_id AND event_type='nursing_report.settings_changed'
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
