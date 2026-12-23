-- MEDICURIA V1544: the latest activity of human resources (GET /api/v1/hr/activity) reads the newest audit records of one hospital.
-- Without this index each opening of the HR home reads the whole audit table. Readings are left out of the index as they are of the list.
-- Plain CREATE INDEX IF NOT EXISTS, not CONCURRENTLY: the migration runner applies a file inside one transaction. The build blocks writes
-- (not reads) to the table until this file commits. No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
CREATE INDEX IF NOT EXISTS audit_latest_activity ON medicuria_hr.audit_events (cell_id,facility_id,occurred_at DESC,event_id) WHERE action NOT LIKE 'READ%';
COMMIT;
