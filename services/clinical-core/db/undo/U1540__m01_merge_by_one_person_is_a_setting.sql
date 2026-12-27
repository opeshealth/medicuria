-- MEDICURIA U1540 - takes V1540 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It stops when the hospital decided about the rule, or when one person asked for and decided a joining: the earlier check refuses such a row.
-- The migrator's list (medicuria_migrator.applied) still names V1540 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE clinical_workflow_rules, patient_merge_requests IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM clinical_workflow_rules WHERE rule_key = 'registration.merge_second_person')
    OR EXISTS (SELECT 1 FROM patient_merge_requests WHERE decided_by = requested_by) THEN
  RAISE EXCEPTION 'one person decided a joining, or the hospital decided about the rule of V1540: keep V1540';
 END IF;
END $u$;
DROP TRIGGER a_patient_merge_rule_stamp ON patient_merge_requests;
DROP FUNCTION patient_merge_rule_stamp();
ALTER TABLE patient_merge_requests DROP CONSTRAINT patient_merge_requests_second_person;
ALTER TABLE patient_merge_requests DROP COLUMN single_person_allowed;
ALTER TABLE patient_merge_requests ADD CHECK (decided_by IS NULL OR decided_by <> requested_by);
-- The catalogue as it stands now, without the rule.
DO $drop$
DECLARE body text;
BEGIN
 SELECT string_agg(format('(%L, %s)', rule_key, CASE WHEN default_on THEN 'true' ELSE 'false' END), E',\n  ' ORDER BY n) INTO STRICT body FROM (
  SELECT rule_key, default_on, row_number() OVER () AS n FROM clinical_workflow_rule_catalogue()) x
  WHERE rule_key <> 'registration.merge_second_person';
 EXECUTE 'CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS '
  || quote_literal(E'\n VALUES\n  ' || body || E'\n');
END
$drop$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
COMMIT;
