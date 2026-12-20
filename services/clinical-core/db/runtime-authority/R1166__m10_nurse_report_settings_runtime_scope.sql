-- MEDICURIA R1166 (runtime-authority overlay) - nurse report settings (V1166). Same shape as R1153: own tenant and facility, a new version is
-- written as its author, and the change writes one undelivered outbox event of this one type (aggregate = the facility).
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1166';
 END IF;
END $guard$;
DROP POLICY IF EXISTS nurse_doctor_report_settings_select ON nurse_doctor_report_settings;
DROP POLICY IF EXISTS nurse_doctor_report_settings_insert ON nurse_doctor_report_settings;
DROP POLICY IF EXISTS m10_doctor_report_settings_outbox_insert ON clinical_outbox;
CREATE POLICY nurse_doctor_report_settings_select ON nurse_doctor_report_settings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY nurse_doctor_report_settings_insert ON nurse_doctor_report_settings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m10_doctor_report_settings_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='nurse_doctor_report_settings' AND aggregate_id=facility_id AND event_type='nursing_report.settings_changed'
  AND delivered_at IS NULL AND delivery_attempts=0);
GRANT SELECT,INSERT ON nurse_doctor_report_settings TO medicuria_clinical_runtime;
COMMIT;
