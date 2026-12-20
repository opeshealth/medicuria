-- MEDICURIA R1153 (runtime-authority overlay) - M10 task reopen setting (V1153). Apply after V1153, only where the restricted runtime role exists.
-- Same shape as R613 (reminder settings): own tenant and facility; a new version is written as its author. The settings change writes
-- one undelivered outbox event of this one type (aggregate = the facility). The reopen stamps nursing_tasks.reopen_rule.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1153';
 END IF;
END $guard$;
DROP POLICY IF EXISTS nursing_task_reopen_settings_select ON nursing_task_reopen_settings;
DROP POLICY IF EXISTS nursing_task_reopen_settings_insert ON nursing_task_reopen_settings;
DROP POLICY IF EXISTS m10_task_reopen_settings_outbox_insert ON clinical_outbox;
CREATE POLICY nursing_task_reopen_settings_select ON nursing_task_reopen_settings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY nursing_task_reopen_settings_insert ON nursing_task_reopen_settings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m10_task_reopen_settings_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='nursing_task_reopen_settings' AND aggregate_id=facility_id AND event_type='nursing_task.reopen_settings_changed'
  AND delivered_at IS NULL AND delivery_attempts=0);
GRANT SELECT,INSERT ON nursing_task_reopen_settings TO medicuria_clinical_runtime;
GRANT UPDATE (reopen_rule) ON nursing_tasks TO medicuria_clinical_runtime;
COMMIT;
