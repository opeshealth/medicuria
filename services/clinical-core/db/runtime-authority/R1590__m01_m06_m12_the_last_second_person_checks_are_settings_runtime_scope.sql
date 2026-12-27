-- MEDICURIA R1590 (runtime-authority overlay) - the runtime role reads and writes the wishes of V1590, each in the name of the person who asks.
-- SELECT and INSERT only. Apply after V1590, only where the restricted runtime role exists.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1590';
 END IF;
END $guard$;
CREATE POLICY clinical_workflow_rule_off_requests_select ON clinical_workflow_rule_off_requests FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY clinical_workflow_rule_off_requests_insert ON clinical_workflow_rule_off_requests FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND requested_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON clinical_workflow_rule_off_requests TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION clinical_workflow_rule_protected(text), clinical_workflow_rule_loose(text), clinical_second_person_flags(), clinical_second_person_flag(text),
 clinical_second_person_flag_version(uuid, uuid, text) TO medicuria_clinical_runtime;
COMMIT;
