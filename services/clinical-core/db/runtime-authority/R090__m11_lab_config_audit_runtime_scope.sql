-- SYNQORIA R090 (runtime-authority overlay) - M11 laboratory governed configuration and command audit: scoped policies and least-privilege grants for synqoria_clinical_runtime.
-- Apply AFTER V001-V093. GATED BUILD (Issue #71): source-integration only; no hospital approval implied. The module stays disabled in the service layer
-- until SYNQORIA_M11_ENABLED and SYNQORIA_M11_AUTHORIZATION_REF are both configured.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='synqoria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision synqoria_clinical_runtime before applying R090';
 END IF;
END $guard$;
CREATE POLICY m11_cfg_select ON lab_config_versions FOR SELECT TO synqoria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m11_cfg_insert ON lab_config_versions FOR INSERT TO synqoria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status='PROPOSED' AND proposed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m11_cfg_review ON lab_config_versions FOR UPDATE TO synqoria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='PROPOSED')
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status IN ('ACTIVE','REJECTED') AND reviewed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m11_cfg_retire ON lab_config_versions FOR UPDATE TO synqoria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='ACTIVE')
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status='RETIRED' AND retired_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON lab_config_versions TO synqoria_clinical_runtime;
GRANT UPDATE (status,reviewed_by,reviewed_at,review_note,retired_by,retired_at) ON lab_config_versions TO synqoria_clinical_runtime;
CREATE POLICY m11_audit_select ON lab_command_audit FOR SELECT TO synqoria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m11_audit_insert ON lab_command_audit FOR INSERT TO synqoria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON lab_command_audit TO synqoria_clinical_runtime;
COMMIT;
