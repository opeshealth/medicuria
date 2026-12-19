-- MEDICURIA R613 (runtime-authority overlay) - M10 task reminders (V613). Apply after V613, only where the restricted runtime role exists.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R613';
 END IF;
END $guard$;
CREATE POLICY nursing_task_reminder_settings_select ON nursing_task_reminder_settings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY nursing_task_reminder_settings_insert ON nursing_task_reminder_settings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON nursing_task_reminder_settings TO medicuria_clinical_runtime;
-- the existing m10_task_update policy (R082) scopes the row; only the new column is added to the column grant
GRANT UPDATE (reminded_at) ON nursing_tasks TO medicuria_clinical_runtime;
COMMIT;
