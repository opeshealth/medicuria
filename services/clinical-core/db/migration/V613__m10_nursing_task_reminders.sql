-- MEDICURIA V613 - M10 task reminders (2-doctor.html Tasks "Remind"; doctor tasks to a colleague). Additive, authority-free (R613 holds grants/policies).
-- A task that is ASSIGNED and not yet reminded gets ONE reminder when the database clock passes due_at minus the facility's reminder lead time.
-- The reminder is a set-once reminded_at on the task, a REMINDED row on the append-only task ledger, a nursing_task.reminder_due outbox event
-- (PHI-free: task id, assignee id, due time) relayed to the M37 notifications inbox, and the hash-chained audit row - all in one transaction.
-- Facility setting m10.tasks.reminderLeadMinutes (registers/facility-settings.d/nursing-task-reminders.json): install default 15 minutes
-- (common ward practice: a nudge a quarter of an hour before the time), allowed 1-240. Without a row the default applies. Each change is a new
-- append-only version with author, time and reason, applied to the next sweep at once.
CREATE TABLE nursing_task_reminder_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version > 0),
 command_id uuid NOT NULL,
 lead_minutes integer NOT NULL CHECK (lead_minutes BETWEEN 1 AND 240),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE FUNCTION nursing_task_reminder_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'task reminder settings are append-only' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER nursing_task_reminder_settings_guard BEFORE UPDATE OR DELETE ON nursing_task_reminder_settings FOR EACH ROW EXECUTE FUNCTION nursing_task_reminder_settings_guard();
ALTER TABLE nursing_task_reminder_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE nursing_task_reminder_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nursing_task_reminder_settings FROM PUBLIC;
REVOKE ALL ON FUNCTION nursing_task_reminder_settings_guard() FROM PUBLIC;

-- set once: a reminder is never cleared or moved (the V082 guard already advances the version on every update)
ALTER TABLE nursing_tasks ADD COLUMN reminded_at timestamptz;
CREATE FUNCTION nursing_tasks_reminder_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF OLD.reminded_at IS NOT NULL AND NEW.reminded_at IS DISTINCT FROM OLD.reminded_at THEN
  RAISE EXCEPTION 'a reminder is set once' USING ERRCODE = '23514';
 END IF;
 IF NEW.reminded_at IS NOT NULL AND OLD.reminded_at IS NULL AND NEW.assigned_to IS NULL THEN
  RAISE EXCEPTION 'only an assigned task is reminded' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER nursing_tasks_reminder_guard BEFORE UPDATE ON nursing_tasks FOR EACH ROW EXECUTE FUNCTION nursing_tasks_reminder_guard();
REVOKE ALL ON FUNCTION nursing_tasks_reminder_guard() FROM PUBLIC;
CREATE INDEX nursing_tasks_remind_idx ON nursing_tasks(tenant_id, facility_id, due_at) WHERE status = 'ASSIGNED' AND reminded_at IS NULL;

ALTER TABLE nursing_task_events DROP CONSTRAINT IF EXISTS nursing_task_events_type_check;
ALTER TABLE nursing_task_events ADD CONSTRAINT nursing_task_events_type_check
 CHECK (event_type IN ('CREATED','ASSIGNED','REASSIGNED','ACCEPTED','PERFORMED','NOT_DONE','VERIFIED','CANCELLED','ESCALATED','HANDED_OVER',
                       'COMMENT','REPEAT_STOPPED','ROUND_SKIPPED','REMINDED'));

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
