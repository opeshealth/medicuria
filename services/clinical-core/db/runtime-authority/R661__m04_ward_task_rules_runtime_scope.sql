-- MEDICURIA R661 (runtime-authority overlay) - M04 ward task rules. Apply after V661, only where the restricted runtime role exists.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R661';
 END IF;
END $guard$;
CREATE POLICY ward_task_rules_select ON ward_task_rules FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY ward_task_rules_insert ON ward_task_rules FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND proposed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY ward_task_rules_update ON ward_task_rules FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND (decided_by IS NULL OR decided_by=NULLIF(current_setting('app.actor_id',true),'')::uuid OR retired_by=NULLIF(current_setting('app.actor_id',true),'')::uuid));
CREATE POLICY ward_task_rule_events_select ON ward_task_rule_events FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY ward_task_rule_events_insert ON ward_task_rule_events FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON ward_task_rules TO medicuria_clinical_runtime;
GRANT SELECT,INSERT ON ward_task_rule_events TO medicuria_clinical_runtime;
COMMIT;
