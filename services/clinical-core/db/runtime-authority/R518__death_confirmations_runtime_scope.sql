-- MEDICURIA R518 (runtime-authority overlay) - doctor death confirmations (V518):
-- least-privilege grants and scoped policies for medicuria_clinical_runtime. Apply AFTER V518.
-- SELECT and INSERT only: confirmations are append-only (the V518 guard refuses UPDATE/DELETE anyway).
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R518';
 END IF;
END $guard$;
CREATE POLICY death_confirmations_select ON death_confirmations FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY death_confirmations_insert ON death_confirmations FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND confirmed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
REVOKE ALL ON death_confirmations FROM PUBLIC;
GRANT SELECT,INSERT ON death_confirmations TO medicuria_clinical_runtime;
COMMIT;
