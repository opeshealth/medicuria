-- MEDICURIA R1142 (runtime-authority overlay) - the M10 task reminder event may be written to the outbox.
-- V613/R613 added task reminders (NursingTaskReminders writes a nursing_task.reminder_due outbox event in the same transaction as the
-- REMINDED ledger row), but no clinical_outbox INSERT policy admitted that event type, so every reminder sweep was refused (42501).
-- Same shape as the other nursing_task outbox policies (R082, R496, R600): own tenant and facility, undelivered, this one event type.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1142';
 END IF;
END $guard$;
DROP POLICY IF EXISTS m10_task_reminder_outbox_insert ON clinical_outbox;
CREATE POLICY m10_task_reminder_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='nursing_task' AND event_type='nursing_task.reminder_due'
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
