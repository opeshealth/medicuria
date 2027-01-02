-- MEDICURIA U1671 - takes V1671 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It stops when the hospital decided about the rule. A published limit that is in force stays in force.
-- The migrator's list (medicuria_migrator.applied) still names V1671 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE clinical_workflow_rules IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM clinical_workflow_rules WHERE rule_key = 'observation.standard_limit_second_person') THEN
  RAISE EXCEPTION 'the hospital uses the choice of V1671: keep V1671';
 END IF;
END $u$;
DROP TRIGGER a_second_person_stamp_standard ON observation_policy_versions;
DROP TRIGGER a_second_person_stamp ON observation_policy_versions;
CREATE TRIGGER a_second_person_stamp BEFORE INSERT OR UPDATE ON observation_policy_versions FOR EACH ROW EXECUTE FUNCTION clinical_second_person_stamp('observation.policy_second_person','reviewed_by');
-- The catalogue as it stands now, without the rule.
DO $drop$
DECLARE body text;
BEGIN
 SELECT string_agg(format('(%L, %s)', rule_key, CASE WHEN default_on THEN 'true' ELSE 'false' END), E',\n  ' ORDER BY n) INTO STRICT body FROM (
  SELECT rule_key, default_on, row_number() OVER () AS n FROM clinical_workflow_rule_catalogue()) x
  WHERE rule_key NOT IN ('observation.standard_limit_second_person');
 EXECUTE 'CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS '
  || quote_literal(E'\n VALUES\n  ' || body || E'\n');
END
$drop$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
COMMIT;
