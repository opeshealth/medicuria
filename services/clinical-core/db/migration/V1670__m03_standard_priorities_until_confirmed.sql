-- MEDICURIA V1670 (M03) - standard triage priorities until the hospital has confirmed its own.
-- Until now a hospital without a confirmed list could give no priority, so the doctor's queue showed none. The rule triage.standard_levels_until_confirmed
-- is ON as shipped: the published five-level scale is offered, and every screen says that the values are still to be confirmed by the medical director.
-- Off: no priority can be given before a list is confirmed, as before. The service holds the levels; a confirmed list always replaces them.
-- The rule only reads: no row of triage_acuity_policy_versions is written for the standard levels, so nobody appears to have approved them.
-- No stored row changes. Grants: none needed. Undo: U1670.
BEGIN;
-- The catalogue is read as it stands and written again with the rule added, so a rule of another file is never lost, whatever the order.
CREATE TEMPORARY TABLE rules_before_v1670 ON COMMIT DROP AS SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue();
DO $add$
DECLARE body text;
BEGIN
 SELECT string_agg(format('(%L, %s)', rule_key, CASE WHEN default_on THEN 'true' ELSE 'false' END), E',\n  ' ORDER BY n) INTO STRICT body FROM (
  SELECT rule_key, default_on, row_number() OVER () AS n FROM rules_before_v1670 WHERE rule_key NOT IN ('triage.standard_levels_until_confirmed')
  UNION ALL VALUES ('triage.standard_levels_until_confirmed', true, 100000)) x;
 EXECUTE 'CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS '
  || quote_literal(E'\n VALUES\n  ' || body || E'\n');
END
$add$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
DO $same$
BEGIN
 IF EXISTS (SELECT rule_key, default_on FROM rules_before_v1670 EXCEPT SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue()) THEN
  RAISE EXCEPTION 'V1670 would drop or change a workflow rule';
 END IF;
END
$same$;
COMMIT;
