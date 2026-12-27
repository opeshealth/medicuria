-- MEDICURIA V1620 (M12, additive): how many days back a scan without a report is still told to the doctor who asked.
--  * imaging_settings.unreported_look_back_days: days beyond unreported_alert_minutes (V1535). A scan recorded earlier is left alone, so a first start,
--    or a start after a long stop, does not announce old work. Default 1, the fixed day of before. Each version of the settings keeps its own value.
-- No new grant: the column belongs to a table whose scoped SELECT and INSERT the runtime role already holds. Undo: db/undo/U1620.
BEGIN;
SET LOCAL lock_timeout = '10s';
ALTER TABLE imaging_settings ADD COLUMN unreported_look_back_days integer NOT NULL DEFAULT 1
 CONSTRAINT imaging_settings_unreported_look_back_days CHECK (unreported_look_back_days BETWEEN 1 AND 30);
COMMIT;
