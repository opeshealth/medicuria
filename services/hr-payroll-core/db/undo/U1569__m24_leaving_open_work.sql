-- M24 U1569 - takes V1569 back. Run by a person, never by the migrator, after the earlier HR service runs again. The recorded lists of open work and
-- the rule stamped on completed cases are lost; the audit records of the completions keep what they said.
-- The migrator's list still names V1569 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='15s';
DROP TRIGGER IF EXISTS leaving_cases_open_work ON medicuria_hr.leaving_cases;
DROP FUNCTION IF EXISTS medicuria_hr.leaving_open_work_rule();
DROP TABLE IF EXISTS medicuria_hr.leaving_open_work;
DROP FUNCTION IF EXISTS medicuria_hr.leaving_guard_open_work();
ALTER TABLE medicuria_hr.leaving_cases DROP COLUMN IF EXISTS open_work_rule;
COMMIT;
