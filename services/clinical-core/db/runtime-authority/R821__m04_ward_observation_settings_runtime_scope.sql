-- MEDICURIA R821 (runtime-authority overlay) - M04 ward observation settings. Apply after V821, only where the restricted runtime role exists.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R821';
 END IF;
END $guard$;
CREATE POLICY adt_ward_observation_settings_select ON adt_ward_observation_settings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY adt_ward_observation_settings_insert ON adt_ward_observation_settings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m04_ward_observation_settings_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='ward_observation_settings' AND event_type IN ('ward.settings_proposed','ward.settings_approved','ward.settings_declined')
  AND delivered_at IS NULL AND delivery_attempts=0);
GRANT SELECT,INSERT ON adt_ward_observation_settings TO medicuria_clinical_runtime;
GRANT INSERT ON clinical_outbox TO medicuria_clinical_runtime;
COMMIT;
