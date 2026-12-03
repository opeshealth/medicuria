-- MEDICURIA R188 (runtime-authority overlay) - M12 viewer launches: scoped policies and least-privilege grants for medicuria_clinical_runtime. GATED BUILD (Issue #71).
-- Apply AFTER V188. Scope is the session setting bound from the verified staff identity.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R188';
 END IF;
END $guard$;
CREATE POLICY m12_launch_select ON imaging_viewer_launches FOR SELECT TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m12_launch_insert ON imaging_viewer_launches FOR INSERT TO medicuria_clinical_runtime WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m12_launch_redeem ON imaging_viewer_launches FOR UPDATE TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid) WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON imaging_viewer_launches TO medicuria_clinical_runtime;
GRANT UPDATE (redeemed_at,session_expires_at) ON imaging_viewer_launches TO medicuria_clinical_runtime;
COMMIT;
