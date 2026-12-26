-- M10 nursing: the oldest overdue task that still sends an alert, in hours after the alert was due. An older task stays on the lists and alerts nobody.
-- A hospital setting (m10.tasks.overdueAlertHours). Undo: undo/U1502__m10_overdue_task_alert_hours.sql
BEGIN;
ALTER TABLE nursing_task_reminder_settings ADD COLUMN overdue_alert_hours integer NOT NULL DEFAULT 24 CHECK (overdue_alert_hours BETWEEN 1 AND 720);
COMMIT;
