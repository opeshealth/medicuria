-- MEDICURIA M34 V011 - the history of settings changes opens at once (27 December 2026).
-- The control panel shows the newest changes of settings. They are few among all records, and without an index of their own every record since the last
-- ones was read first: nine seconds with 100 000 records, and longer every day. The two conditions below are written word for word in ActivityStore
-- (SETTING_ACTION, ONLY_READ and SETTING_CODE); the database uses the index only while they are the same.
-- Changes no record and no right. Apply AFTER V010; both services work with and without it. Undo: db/undo/U011.
BEGIN;
SET LOCAL lock_timeout='15s';
CREATE INDEX IF NOT EXISTS m34_events_settings_time ON medicuria_audit.evidence_events(cell_id,facility_id,occurred_at DESC,id DESC)
 WHERE action ~ '(^|_)(SETTINGS?|CONFIG|CONFIGURE|POLICY|RULES?)(_|$)' AND action !~ '_(READ|VIEWED|OPENED)$';
CREATE INDEX IF NOT EXISTS m34_events_settings_source_time ON medicuria_audit.evidence_events(cell_id,facility_id,source_id,occurred_at DESC,id DESC)
 WHERE action ~ '^((CHANGED?|SET|APPLY|MODULE_SWITCHED|AUTHORITY_WORK_BY_JOB_CHANGE|TIME_ZONE_SET)$|RECEPTION_PUBLISH_|DOCTOR_APPOINTMENTS_)';
COMMIT;
