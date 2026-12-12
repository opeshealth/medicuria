-- MEDICURIA R504 (runtime-authority overlay) - hospital workflow rules. Apply after V504, only where the restricted runtime role exists.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R504';
 END IF;
END $guard$;
CREATE POLICY clinical_workflow_rules_select ON clinical_workflow_rules FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY clinical_workflow_rules_insert ON clinical_workflow_rules FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON clinical_workflow_rules TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION clinical_workflow_rule_catalogue() TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION clinical_workflow_rule_on(uuid,uuid,text) TO medicuria_clinical_runtime;
COMMIT;
