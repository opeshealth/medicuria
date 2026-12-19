-- MEDICURIA R711 (runtime-authority overlay) - M03 emergency settings (V711): least-privilege grants and scoped policies for
-- medicuria_clinical_runtime. Apply AFTER V711. SELECT and INSERT only: the table is append-only. Every insert is bound to the session's tenant,
-- facility and actor; the clinical:workflow_rules capability is checked by the handler.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R711';
 END IF;
END $guard$;
CREATE POLICY m03_emergency_settings_select ON emergency_settings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m03_emergency_settings_insert ON emergency_settings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON emergency_settings TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION emergency_settings_default() TO medicuria_clinical_runtime;
COMMIT;
