-- MEDICURIA R037 (runtime-authority overlay, NOT a schema migration) - M03 emergency intake link table (V036) for medicuria_clinical_runtime.
-- Apply AFTER V001-V036 and R001/R035, as the migration owner. Scope = transaction-local app.tenant_id / app.facility_id / app.actor_id set
-- by the server from the verified identity. SELECT + INSERT only: the link is immutable. Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R037';
 END IF;
END $guard$;
CREATE POLICY m03_emergency_select ON m03_emergency_intakes FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m03_emergency_insert ON m03_emergency_intakes FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND registered_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON m03_emergency_intakes TO medicuria_clinical_runtime;
COMMIT;
