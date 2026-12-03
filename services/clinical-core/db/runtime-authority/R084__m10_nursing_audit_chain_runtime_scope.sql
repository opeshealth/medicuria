-- MEDICURIA R084 (runtime-authority overlay) - M10 nursing audit chain: scoped read and append-only insert for medicuria_clinical_runtime.
-- GATED BUILD (Issue #71): apply AFTER V001-V084. Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R084';
 END IF;
END $guard$;
CREATE POLICY m10_audit_select ON nursing_audit_chain FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_audit_insert ON nursing_audit_chain FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON nursing_audit_chain TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION nursing_audit_chain_first_break(uuid,uuid) TO medicuria_clinical_runtime;
COMMIT;
