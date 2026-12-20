-- MEDICURIA V1145: indexes for the imaging worklist screens staff open all day (ImagingJdbc.worklist).
-- Every list is ordered by a time column with LIMIT 200; without an index in that order each load scanned and sorted the whole table.
-- All indexes lead with (tenant_id, facility_id), the predicates the row-level security policies add.
-- Plain CREATE INDEX IF NOT EXISTS inside one transaction: each build blocks writes (not reads) to its table until commit, so apply in a
-- quiet period. No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
-- "requests": all requests, newest first.
CREATE INDEX IF NOT EXISTS imaging_requests_recent_idx ON imaging_requests (tenant_id, facility_id, created_at DESC, request_id DESC);
-- "screening": requests waiting for a screening review, oldest first.
CREATE INDEX IF NOT EXISTS imaging_requests_screening_queue_idx ON imaging_requests (tenant_id, facility_id, created_at, request_id)
  WHERE screening_state = 'PENDING_REVIEW' AND cancelled_at IS NULL;
-- "schedule" / "acquisition" / unbooked: live requests that are not cancelled, oldest first.
CREATE INDEX IF NOT EXISTS imaging_requests_open_queue_idx ON imaging_requests (tenant_id, facility_id, created_at, request_id)
  WHERE cancelled_at IS NULL;
-- default (reporting) list: submitted reports waiting for verification, oldest first.
CREATE INDEX IF NOT EXISTS imaging_report_versions_submitted_idx ON imaging_report_versions (tenant_id, facility_id, submitted_at, version_id)
  WHERE status = 'SUBMITTED';
-- "verified" list and latest verified version per request (LATERAL ... ORDER BY version_no DESC LIMIT 1).
CREATE INDEX IF NOT EXISTS imaging_report_versions_verified_idx ON imaging_report_versions (tenant_id, facility_id, request_id, version_no DESC)
  WHERE status = 'VERIFIED';
-- "events" list: newest events first.
CREATE INDEX IF NOT EXISTS imaging_events_recent_idx ON imaging_events (tenant_id, facility_id, occurred_at DESC, seq DESC);
COMMIT;
