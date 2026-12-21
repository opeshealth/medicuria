-- MEDICURIA R1171 (runtime-authority overlay) - M03 doctor's home settings (V1171). Apply after V1171, only where the restricted runtime role
-- exists. Same shape as R1154: own tenant and facility; a new version is written as its author. The change's audit row goes to
-- consultation_audit (policy consultation_audit_insert, R421); no outbox event: nothing outside this service acts on it.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1171';
 END IF;
END $guard$;
DROP POLICY IF EXISTS consultation_home_settings_select ON consultation_home_settings;
DROP POLICY IF EXISTS consultation_home_settings_insert ON consultation_home_settings;
CREATE POLICY consultation_home_settings_select ON consultation_home_settings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY consultation_home_settings_insert ON consultation_home_settings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON consultation_home_settings TO medicuria_clinical_runtime;
COMMIT;
