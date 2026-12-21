-- MEDICURIA R1173 (runtime-authority overlay) - doctor desk settings (V1173).
-- Read and append only, own tenant and facility; a row is always written in the name of the signed-in person. Apply after V1173 and R051 (the audit
-- row goes to safety_command_audit, whose policy is R051). No outbox event: nothing is handed to another service.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1173';
 END IF;
END $guard$;
DROP POLICY IF EXISTS doctor_desk_settings_select ON doctor_desk_settings;
DROP POLICY IF EXISTS doctor_desk_settings_insert ON doctor_desk_settings;
CREATE POLICY doctor_desk_settings_select ON doctor_desk_settings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY doctor_desk_settings_insert ON doctor_desk_settings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON doctor_desk_settings TO medicuria_clinical_runtime;
COMMIT;
