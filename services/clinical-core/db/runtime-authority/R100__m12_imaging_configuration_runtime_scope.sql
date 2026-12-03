-- MEDICURIA R100 (runtime-authority overlay) - M12 imaging governed configuration: scoped policies and least-privilege grants for medicuria_clinical_runtime. DARK GATED BUILD (Issue #71).
-- Apply AFTER V001-V104. Scope (tenant, facility, actor) is the session setting bound from the verified bearer; actor-bound WITH CHECKs make direct-SQL impersonation of another
-- person fail (the database, not only the service, enforces who may stamp author / verifier / reviewer). Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R100';
 END IF;
END $guard$;
CREATE POLICY m12_cfg_select ON imaging_config_items FOR SELECT TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_cfg_insert ON imaging_config_items FOR INSERT TO medicuria_clinical_runtime WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='DRAFT' AND drafted_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m12_cfg_approve ON imaging_config_items FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='DRAFT')
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND ((status='ACTIVE' AND approved_by=NULLIF(current_setting('app.actor_id',true),'')::uuid) OR (status='RETIRED' AND retired_by=NULLIF(current_setting('app.actor_id',true),'')::uuid)));
CREATE POLICY m12_cfg_retire ON imaging_config_items FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='ACTIVE')
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='RETIRED' AND retired_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON imaging_config_items TO medicuria_clinical_runtime;
GRANT UPDATE (status,approved_by,approved_at,approve_authorization_ref,retired_by,retired_at) ON imaging_config_items TO medicuria_clinical_runtime;
COMMIT;
