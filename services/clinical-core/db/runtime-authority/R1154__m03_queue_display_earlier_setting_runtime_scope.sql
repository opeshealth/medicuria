-- MEDICURIA R1154 (runtime-authority overlay) - M03 waiting-room display setting (V1154). Apply after V1154, only where the restricted
-- runtime role exists. Same shape as R1153: own tenant and facility; a new version is written as its author. The change's audit row goes to
-- consultation_audit (policy consultation_audit_insert, R421); no outbox event: nothing outside this service acts on it.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1154';
 END IF;
END $guard$;
DROP POLICY IF EXISTS consultation_display_settings_select ON consultation_display_settings;
DROP POLICY IF EXISTS consultation_display_settings_insert ON consultation_display_settings;
CREATE POLICY consultation_display_settings_select ON consultation_display_settings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY consultation_display_settings_insert ON consultation_display_settings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON consultation_display_settings TO medicuria_clinical_runtime;
COMMIT;
