-- Undo of V1502. Only after the earlier service runs again; the hours the hospital chose are lost.
BEGIN;
ALTER TABLE nursing_task_reminder_settings DROP COLUMN overdue_alert_hours;
COMMIT;
