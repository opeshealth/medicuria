-- MEDICURIA U1542 - takes V1542 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It stops when the hospital decided about the rule, or when one person proposed and decided the priorities: the earlier check refuses such a row.
-- The migrator's list (medicuria_migrator.applied) still names V1542 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE clinical_workflow_rules, triage_acuity_policy_versions IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM clinical_workflow_rules WHERE rule_key = 'triage.priority_policy_second_person')
    OR EXISTS (SELECT 1 FROM triage_acuity_policy_versions WHERE reviewed_by = proposed_by) THEN
  RAISE EXCEPTION 'the hospital uses the choice of V1542: keep V1542';
 END IF;
END $u$;
DROP TRIGGER a_triage_acuity_policy_rule_stamp ON triage_acuity_policy_versions;
DROP FUNCTION triage_acuity_policy_rule_stamp();
ALTER TABLE triage_acuity_policy_versions DROP CONSTRAINT triage_acuity_policy_second_person;
ALTER TABLE triage_acuity_policy_versions DROP COLUMN single_person_allowed;
ALTER TABLE triage_acuity_policy_versions ADD CHECK (reviewed_by IS NULL OR reviewed_by <> proposed_by);
-- The catalogue as it stands now, without the rule.
DO $drop$
DECLARE body text;
BEGIN
 SELECT string_agg(format('(%L, %s)', rule_key, CASE WHEN default_on THEN 'true' ELSE 'false' END), E',\n  ' ORDER BY n) INTO STRICT body FROM (
  SELECT rule_key, default_on, row_number() OVER () AS n FROM clinical_workflow_rule_catalogue()) x
  WHERE rule_key NOT IN ('triage.priority_policy_second_person');
 EXECUTE 'CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS '
  || quote_literal(E'\n VALUES\n  ' || body || E'\n');
END
$drop$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
COMMIT;
