-- MEDICURIA U016 (analytics-core) - takes V016 back. Run by a person, never by the migrator, and only after the earlier analytics-core runs again.
-- It stops when one person did both steps on a row: the earlier check refuses every later change of such a row.
-- Afterwards another person is always needed again, as V001 and V011 ask. Lost: the stamps; the audit records stay.
-- The migrator's list (medicuria_migrator.applied) still names V016 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_analytics.metric_definitions,medicuria_analytics.exports,medicuria_analytics.stat_reports IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_analytics.metric_definitions WHERE approved_by=created_by) THEN RAISE EXCEPTION 'one person approved an own metric: keep V016'; END IF;
 IF EXISTS(SELECT 1 FROM medicuria_analytics.exports WHERE approved_by=requested_by) THEN RAISE EXCEPTION 'one person approved an own export: keep V016'; END IF;
 IF EXISTS(SELECT 1 FROM medicuria_analytics.stat_reports WHERE approved_by=prepared_by) THEN RAISE EXCEPTION 'one person approved an own report: keep V016'; END IF;
END $u$;
DROP TRIGGER a_metric_definitions_person_rule ON medicuria_analytics.metric_definitions;
ALTER TABLE medicuria_analytics.metric_definitions DROP CONSTRAINT metric_approver_independent;
ALTER TABLE medicuria_analytics.metric_definitions ADD CONSTRAINT metric_approver_independent CHECK(approved_by IS NULL OR approved_by<>created_by),DROP COLUMN single_person_allowed;
DROP TRIGGER a_exports_person_rule ON medicuria_analytics.exports;
ALTER TABLE medicuria_analytics.exports DROP CONSTRAINT export_approver_independent;
ALTER TABLE medicuria_analytics.exports ADD CONSTRAINT export_approver_independent CHECK(approved_by IS NULL OR approved_by<>requested_by),DROP COLUMN single_person_allowed;
DROP TRIGGER a_stat_reports_person_rule ON medicuria_analytics.stat_reports;
ALTER TABLE medicuria_analytics.stat_reports DROP CONSTRAINT stat_approver_independent;
ALTER TABLE medicuria_analytics.stat_reports ADD CONSTRAINT stat_approver_independent CHECK(approved_by IS NULL OR approved_by<>prepared_by),DROP COLUMN single_person_allowed;
DROP FUNCTION medicuria_analytics.person_rule();
COMMIT;
