-- MEDICURIA R060 (runtime-authority overlay) - M08 governed configuration and command ledger. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
-- Apply AFTER V060. Configuration is tenant-wide. The maker and the checker are the acting identity; a caller cannot write another name.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R060';
 END IF;
END $guard$;

CREATE POLICY m08_cfg_select ON medication_governed_config FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid);
CREATE POLICY m08_cfg_insert ON medication_governed_config FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND proposed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid AND status='DRAFT');
CREATE POLICY m08_cfg_update ON medication_governed_config FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND (status='RETIRED' OR approved_by=NULLIF(current_setting('app.actor_id',true),'')::uuid));
GRANT SELECT,INSERT ON medication_governed_config TO medicuria_clinical_runtime;
GRANT UPDATE (status,approved_by,approved_at,retired_at) ON medication_governed_config TO medicuria_clinical_runtime;

CREATE POLICY m08_cmd_select ON medication_commands FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m08_cmd_insert ON medication_commands FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON medication_commands TO medicuria_clinical_runtime;

COMMIT;
