-- MEDICURIA R961 (runtime-authority overlay) - M08 medication review-due setting. Apply after V961, only where the restricted runtime role exists.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R961';
 END IF;
END $guard$;
CREATE POLICY medication_review_settings_select ON medication_review_settings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY medication_review_settings_insert ON medication_review_settings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON medication_review_settings TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION medication_review_default_hours() TO medicuria_clinical_runtime;
CREATE POLICY m08_review_setting_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='medication_review_setting' AND event_type='medication.review_setting.changed' AND aggregate_revision>=1
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
