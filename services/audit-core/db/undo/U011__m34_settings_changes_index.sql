-- Undo of V011: the history of settings changes is slow again; no record is touched.
BEGIN;
DROP INDEX IF EXISTS medicuria_audit.m34_events_settings_time;
DROP INDEX IF EXISTS medicuria_audit.m34_events_settings_source_time;
COMMIT;
