-- MEDICURIA R103 (runtime-authority overlay) - M12 imaging report versions: scoped policies and least-privilege grants for medicuria_clinical_runtime. DARK GATED BUILD (Issue #71).
-- Apply AFTER V001-V104. Scope (tenant, facility, actor) is the session setting bound from the verified bearer; actor-bound WITH CHECKs make direct-SQL impersonation of another
-- person fail (the database, not only the service, enforces who may stamp author / verifier / reviewer). Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R103';
 END IF;
END $guard$;
CREATE POLICY m12_rpt_select ON imaging_report_versions FOR SELECT TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m12_rpt_insert ON imaging_report_versions FOR INSERT TO medicuria_clinical_runtime WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND author_id=NULLIF(current_setting('app.actor_id',true),'')::uuid AND status='DRAFT');
CREATE POLICY m12_rpt_author ON imaging_report_versions FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='DRAFT' AND author_id=NULLIF(current_setting('app.actor_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status IN ('DRAFT','SUBMITTED') AND author_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m12_rpt_verify ON imaging_report_versions FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='SUBMITTED' AND author_id<>NULLIF(current_setting('app.actor_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND author_id<>NULLIF(current_setting('app.actor_id',true),'')::uuid AND ((status='VERIFIED' AND verified_by=NULLIF(current_setting('app.actor_id',true),'')::uuid) OR (status='RETURNED' AND returned_by=NULLIF(current_setting('app.actor_id',true),'')::uuid)));
GRANT SELECT,INSERT ON imaging_report_versions TO medicuria_clinical_runtime;
GRANT UPDATE (findings,impression,comparison,critical_finding,critical_definition_id,status,row_version,submitted_at,verified_by,verified_at,verify_authorization_ref,returned_by,returned_at,return_reason_code)
 ON imaging_report_versions TO medicuria_clinical_runtime;
COMMIT;
