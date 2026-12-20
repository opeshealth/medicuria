-- MEDICURIA R740 (runtime-authority overlay) - M03 emergency intake companion (V740): least-privilege grants and scoped policies for
-- medicuria_clinical_runtime. Apply AFTER V740. SELECT and INSERT only (append-only); every insert is bound to the session's tenant,
-- facility and actor.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R740';
 END IF;
END $guard$;
CREATE POLICY m03_intake_companion_select ON m03_emergency_intake_companions FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m03_intake_companion_insert ON m03_emergency_intake_companions FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON m03_emergency_intake_companions TO medicuria_clinical_runtime;
COMMIT;
