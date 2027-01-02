-- MEDICURIA U1660 - takes V1660 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It stops when the hospital decided about the rule or when one person did and checked a task: that would be lost.
BEGIN;
SET LOCAL lock_timeout = '10s';
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM clinical_workflow_rules WHERE rule_key = 'nursing.task_verification_second_person')
    OR EXISTS (SELECT 1 FROM clinical_workflow_rule_off_requests WHERE rule_key = 'nursing.task_verification_second_person')
    OR EXISTS (SELECT 1 FROM nursing_tasks WHERE verified_by = outcome_by) THEN
  RAISE EXCEPTION 'the hospital used the rule of V1660: keep V1660';
 END IF;
END $u$;
DROP TRIGGER nursing_tasks_check_rule ON nursing_tasks;
DROP FUNCTION nursing_tasks_check_rule();
ALTER TABLE nursing_tasks DROP CONSTRAINT nursing_tasks_checked_by_another;
ALTER TABLE nursing_tasks ADD CHECK (verified_by IS NULL OR (verified_by <> outcome_by AND requires_verification));
ALTER TABLE nursing_tasks DROP COLUMN single_person_check;
DO $drop$
DECLARE body text;
BEGIN
 SELECT string_agg(format('(%L, %s)', rule_key, CASE WHEN default_on THEN 'true' ELSE 'false' END), E',\n  ' ORDER BY n) INTO STRICT body FROM (
  SELECT rule_key, default_on, row_number() OVER () AS n FROM clinical_workflow_rule_catalogue()) x WHERE rule_key <> 'nursing.task_verification_second_person';
 EXECUTE 'CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS '
  || quote_literal(E'\n VALUES\n  ' || body || E'\n');
END $drop$;
COMMIT;
