-- MEDICURIA R602 (runtime-authority overlay) - nurse death reports (V602): read and append only, own facility, the
-- reporter is the signed-in actor; the outbox event that asks M37 to call the doctor on duty.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R602';
 END IF;
END $guard$;
CREATE POLICY m10_death_report_select ON nurse_death_reports FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_death_report_insert ON nurse_death_reports FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND reported_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON nurse_death_reports TO medicuria_clinical_runtime;
CREATE POLICY m10_death_report_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='nurse_death_report' AND event_type='nursing_death.reported'
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
