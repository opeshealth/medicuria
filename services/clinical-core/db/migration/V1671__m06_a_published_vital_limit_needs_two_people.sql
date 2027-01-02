-- MEDICURIA V1671 (M06) - a published critical limit for a vital sign is put in force by two people, unless the hospital decides otherwise.
-- The page of the measurement rules now offers the limits of a published triage sheet (StandardVitalLimits). Nobody of the hospital typed them, so the new
-- rule observation.standard_limit_second_person is ON as shipped: the person who sends one does not approve it. Limits the hospital enters itself keep their
-- own rule (V1220). A rule that ends with second_person is switched off by two people (V1590).
-- The check of V1220 stays as it is; only the rule stamped on the row now depends on the source of the limit.
-- No limit is inserted and no stored row changes. Grants: none needed. Undo: U1671.
BEGIN;
-- The catalogue is read as it stands and written again with the rule added, so a rule of another file is never lost, whatever the order.
CREATE TEMPORARY TABLE rules_before_v1671 ON COMMIT DROP AS SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue();
DO $add$
DECLARE body text;
BEGIN
 SELECT string_agg(format('(%L, %s)', rule_key, CASE WHEN default_on THEN 'true' ELSE 'false' END), E',\n  ' ORDER BY n) INTO STRICT body FROM (
  SELECT rule_key, default_on, row_number() OVER () AS n FROM rules_before_v1671 WHERE rule_key NOT IN ('observation.standard_limit_second_person')
  UNION ALL VALUES ('observation.standard_limit_second_person', true, 100000)) x;
 EXECUTE 'CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS '
  || quote_literal(E'\n VALUES\n  ' || body || E'\n');
END
$add$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
DO $same$
BEGIN
 IF EXISTS (SELECT rule_key, default_on FROM rules_before_v1671 EXCEPT SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue()) THEN
  RAISE EXCEPTION 'V1671 would drop or change a workflow rule';
 END IF;
END
$same$;
DROP TRIGGER a_second_person_stamp ON observation_policy_versions;
CREATE TRIGGER a_second_person_stamp BEFORE INSERT OR UPDATE ON observation_policy_versions FOR EACH ROW WHEN (NEW.source_ref NOT LIKE 'Standard value:%')
 EXECUTE FUNCTION clinical_second_person_stamp('observation.policy_second_person','reviewed_by');
CREATE TRIGGER a_second_person_stamp_standard BEFORE INSERT OR UPDATE ON observation_policy_versions FOR EACH ROW WHEN (NEW.source_ref LIKE 'Standard value:%')
 EXECUTE FUNCTION clinical_second_person_stamp('observation.standard_limit_second_person','reviewed_by');
COMMIT;
