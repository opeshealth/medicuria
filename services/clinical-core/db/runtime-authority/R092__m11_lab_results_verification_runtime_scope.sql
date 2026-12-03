-- MEDICURIA R092 (runtime-authority overlay) - M11 laboratory results and verification ledger: scoped policies and least-privilege grants for medicuria_clinical_runtime.
-- Apply AFTER V001-V093. GATED BUILD (Issue #71): source-integration only; no hospital approval implied. The module stays disabled in the service layer
-- until MEDICURIA_M11_ENABLED and MEDICURIA_M11_AUTHORIZATION_REF are both configured.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R092';
 END IF;
END $guard$;
CREATE POLICY m11_res_select ON lab_results FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m11_res_insert ON lab_results FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status='ENTERED' AND entered_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m11_res_update ON lab_results FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status IN ('ENTERED','VERIFIED'))
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND ((status='VERIFIED' AND verified_by=NULLIF(current_setting('app.actor_id',true),'')::uuid) OR (status IN ('RETURNED','SUPERSEDED','AMENDED') AND closed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid)));
GRANT SELECT,INSERT ON lab_results TO medicuria_clinical_runtime;
GRANT UPDATE (status,verified_by,verified_at,closed_by,closed_at) ON lab_results TO medicuria_clinical_runtime;
CREATE POLICY m11_ver_select ON lab_result_verifications FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m11_ver_insert ON lab_result_verifications FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND verifier_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON lab_result_verifications TO medicuria_clinical_runtime;
COMMIT;
