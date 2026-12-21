-- MEDICURIA R1165 (runtime-authority overlay) - nurse reports to the doctor (V1165): read and append only, own tenant and facility.
-- recorded_by is always the session actor. reported_by may differ in one case only: a dose that was not given, where the relay writes the
-- report from the M09 event and names the nurse who recorded the dose.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1165';
 END IF;
END $guard$;
DROP POLICY IF EXISTS m10_doctor_report_select ON nurse_doctor_reports;
DROP POLICY IF EXISTS m10_doctor_report_insert ON nurse_doctor_reports;
DROP POLICY IF EXISTS m10_doctor_report_delivery_select ON nurse_doctor_report_deliveries;
DROP POLICY IF EXISTS m10_doctor_report_delivery_insert ON nurse_doctor_report_deliveries;
DROP POLICY IF EXISTS m10_doctor_report_outbox_insert ON clinical_outbox;
CREATE POLICY m10_doctor_report_select ON nurse_doctor_reports FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_doctor_report_insert ON nurse_doctor_reports FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid
  AND (reported_by=recorded_by OR kind='DOSE_NOT_GIVEN'));
CREATE POLICY m10_doctor_report_delivery_select ON nurse_doctor_report_deliveries FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_doctor_report_delivery_insert ON nurse_doctor_report_deliveries FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m10_doctor_report_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='nurse_doctor_report' AND event_type='nursing_report.raised'
  AND delivered_at IS NULL AND delivery_attempts=0);
GRANT SELECT,INSERT ON nurse_doctor_reports,nurse_doctor_report_deliveries TO medicuria_clinical_runtime;
COMMIT;
