-- MEDICURIA U018 (analytics-core) - takes V018 back. Run by a person, never by the migrator, before U017, and only after the earlier analytics-core runs again.
-- Afterwards a due report, a queued report and an expired export wait until somebody asks for the work. No stored row is lost.
-- The migrator's list (medicuria_migrator.applied) still names V018 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
DROP FUNCTION medicuria_analytics.m28_report_work(timestamptz,integer);
DROP INDEX medicuria_analytics.exports_ready;
DROP INDEX medicuria_analytics.runs_queued;
DROP INDEX medicuria_analytics.schedules_due;
DROP POLICY m28_report_work_owner ON medicuria_analytics.exports;
DROP POLICY m28_report_work_owner ON medicuria_analytics.report_runs;
DROP POLICY m28_report_work_owner ON medicuria_analytics.schedules;
COMMIT;
