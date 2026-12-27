-- MEDICURIA U1571 - takes V1571 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It stops when the hospital decided about one of the three rules, or when one person proposed and decided: the earlier checks refuse such a row.
-- The migrator's list (medicuria_migrator.applied) still names V1571 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE clinical_workflow_rules, ward_round_frequency_proposals, adt_ward_observation_settings, nursing_task_policies IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM clinical_workflow_rules WHERE rule_key IN ('ward.round_hours_second_person', 'ward.limits_second_person', 'nursing.task_rules_second_person'))
    OR EXISTS (SELECT 1 FROM ward_round_frequency_proposals WHERE confirmed_by = proposed_by)
    OR EXISTS (SELECT 1 FROM adt_ward_observation_settings WHERE kind <> 'PROPOSED' AND changed_by = proposed_by)
    OR EXISTS (SELECT 1 FROM nursing_task_policies WHERE reviewed_by = proposed_by) THEN
  RAISE EXCEPTION 'the hospital uses the choice of V1571: keep V1571';
 END IF;
END $u$;
DROP TRIGGER a_ward_round_frequency_rule_stamp ON ward_round_frequency_proposals;
DROP FUNCTION ward_round_frequency_rule_stamp();
ALTER TABLE ward_round_frequency_proposals DROP CONSTRAINT ward_round_frequency_second_person;
ALTER TABLE ward_round_frequency_proposals DROP COLUMN single_person_allowed;
ALTER TABLE ward_round_frequency_proposals ADD CHECK (confirmed_by IS NULL OR confirmed_by <> proposed_by);
DROP TRIGGER a_ward_observation_settings_rule_stamp ON adt_ward_observation_settings;
DROP FUNCTION ward_observation_settings_rule_stamp();
ALTER TABLE adt_ward_observation_settings DROP CONSTRAINT ward_observation_settings_second_person;
ALTER TABLE adt_ward_observation_settings DROP COLUMN single_person_allowed;
ALTER TABLE adt_ward_observation_settings ADD CHECK (kind = 'PROPOSED' OR changed_by <> proposed_by);
DROP TRIGGER a_nursing_task_policy_rule_stamp ON nursing_task_policies;
DROP FUNCTION nursing_task_policy_rule_stamp();
ALTER TABLE nursing_task_policies DROP CONSTRAINT nursing_task_policy_second_person;
ALTER TABLE nursing_task_policies DROP COLUMN single_person_allowed;
ALTER TABLE nursing_task_policies ADD CHECK (reviewed_by IS NULL OR reviewed_by <> proposed_by);
-- The catalogue as it stands now, without the three rules.
DO $drop$
DECLARE body text;
BEGIN
 SELECT string_agg(format('(%L, %s)', rule_key, CASE WHEN default_on THEN 'true' ELSE 'false' END), E',\n  ' ORDER BY n) INTO STRICT body FROM (
  SELECT rule_key, default_on, row_number() OVER () AS n FROM clinical_workflow_rule_catalogue()) x
  WHERE rule_key NOT IN ('ward.round_hours_second_person', 'ward.limits_second_person', 'nursing.task_rules_second_person');
 EXECUTE 'CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS '
  || quote_literal(E'\n VALUES\n  ' || body || E'\n');
END
$drop$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
COMMIT;
