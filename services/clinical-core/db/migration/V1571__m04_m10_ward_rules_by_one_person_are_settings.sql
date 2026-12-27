-- MEDICURIA V1571 (M04, M10) - three decisions about ward work may be made by one person where the hospital chooses so.
--   ward.round_hours_second_person   the hours between rounds of a ward (V482)
--   ward.limits_second_person          the ward settings: rounds, warning limits and bed rules (V821)
--   nursing.task_rules_second_person   the nursing task rules (V080)
-- Until now the person who proposed could never decide. The three rules are ON by default, as before. Off: the person who proposed may also decide, when they hold that right.
-- The row keeps both names. The database stamps the rule on the decision, always from the hospital's setting and never from what the writer sent; the check reads the stamp.
-- Unchanged: a decided version never changes, and the administration policy of the medicines keeps its second person, because it says which medicines need a witness.
-- No stored row changes. Grants: none needed. Undo: U1571.
BEGIN;
-- The catalogue is read as it stands and written again with the rules added, so a rule of another file is never lost, whatever the order.
CREATE TEMPORARY TABLE rules_before_v1571 ON COMMIT DROP AS SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue();
DO $add$
DECLARE body text;
BEGIN
 SELECT string_agg(format('(%L, %s)', rule_key, CASE WHEN default_on THEN 'true' ELSE 'false' END), E',\n  ' ORDER BY n) INTO STRICT body FROM (
  SELECT rule_key, default_on, row_number() OVER () AS n FROM rules_before_v1571 WHERE rule_key NOT IN ('ward.round_hours_second_person', 'ward.limits_second_person', 'nursing.task_rules_second_person')
  UNION ALL VALUES ('ward.round_hours_second_person', true, 100000), ('ward.limits_second_person', true, 100001), ('nursing.task_rules_second_person', true, 100002)) x;
 EXECUTE 'CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS '
  || quote_literal(E'\n VALUES\n  ' || body || E'\n');
END
$add$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
DO $same$
BEGIN
 IF EXISTS (SELECT rule_key, default_on FROM rules_before_v1571 EXCEPT SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue()) THEN
  RAISE EXCEPTION 'V1571 would drop or change a workflow rule';
 END IF;
END
$same$;

ALTER TABLE ward_round_frequency_proposals ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN ward_round_frequency_proposals.single_person_allowed IS 'True when the rule ward.round_hours_second_person was off at the decision (V1571)';
-- Stamps the rule on the decision; at every other step the stamp says no.
CREATE FUNCTION ward_round_frequency_rule_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 IF TG_OP = 'INSERT' THEN NEW.single_person_allowed := false; RETURN NEW; END IF;
 NEW.single_person_allowed := OLD.single_person_allowed;
 IF OLD.status = 'PROPOSED' AND NEW.status = 'CONFIRMED' THEN
  NEW.single_person_allowed := NOT clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'ward.round_hours_second_person');
 END IF;
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION ward_round_frequency_rule_stamp() FROM PUBLIC;
CREATE TRIGGER a_ward_round_frequency_rule_stamp BEFORE INSERT OR UPDATE ON ward_round_frequency_proposals FOR EACH ROW EXECUTE FUNCTION ward_round_frequency_rule_stamp();
-- The earlier check has no name of its own: it is found by what it says. The new one adds the hospital's rule.
DO $names$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'ward_round_frequency_proposals'::regclass AND contype = 'c'
  AND position('confirmed_by <> proposed_by' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE ward_round_frequency_proposals DROP CONSTRAINT %I', n);
END $names$;
ALTER TABLE ward_round_frequency_proposals ADD CONSTRAINT ward_round_frequency_second_person
 CHECK (confirmed_by IS NULL OR confirmed_by <> proposed_by OR single_person_allowed);

ALTER TABLE adt_ward_observation_settings ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN adt_ward_observation_settings.single_person_allowed IS 'True when the rule ward.limits_second_person was off at the decision (V1571)';
-- Stamps the rule on the decision; at every other step the stamp says no.
CREATE FUNCTION ward_observation_settings_rule_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 NEW.single_person_allowed := NEW.kind <> 'PROPOSED' AND NOT clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'ward.limits_second_person');
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION ward_observation_settings_rule_stamp() FROM PUBLIC;
CREATE TRIGGER a_ward_observation_settings_rule_stamp BEFORE INSERT ON adt_ward_observation_settings FOR EACH ROW EXECUTE FUNCTION ward_observation_settings_rule_stamp();
-- The earlier check has no name of its own: it is found by what it says. The new one adds the hospital's rule.
DO $names$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'adt_ward_observation_settings'::regclass AND contype = 'c'
  AND position('changed_by <> proposed_by' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE adt_ward_observation_settings DROP CONSTRAINT %I', n);
END $names$;
ALTER TABLE adt_ward_observation_settings ADD CONSTRAINT ward_observation_settings_second_person
 CHECK (kind = 'PROPOSED' OR changed_by <> proposed_by OR single_person_allowed);

ALTER TABLE nursing_task_policies ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN nursing_task_policies.single_person_allowed IS 'True when the rule nursing.task_rules_second_person was off at the decision (V1571)';
-- Stamps the rule on the decision; at every other step the stamp says no.
CREATE FUNCTION nursing_task_policy_rule_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 IF TG_OP = 'INSERT' THEN NEW.single_person_allowed := false; RETURN NEW; END IF;
 NEW.single_person_allowed := OLD.single_person_allowed;
 IF OLD.status = 'PROPOSED' AND NEW.status IN ('ACTIVE','REJECTED') THEN
  NEW.single_person_allowed := NOT clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'nursing.task_rules_second_person');
 END IF;
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION nursing_task_policy_rule_stamp() FROM PUBLIC;
CREATE TRIGGER a_nursing_task_policy_rule_stamp BEFORE INSERT OR UPDATE ON nursing_task_policies FOR EACH ROW EXECUTE FUNCTION nursing_task_policy_rule_stamp();
-- The earlier check has no name of its own: it is found by what it says. The new one adds the hospital's rule.
DO $names$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'nursing_task_policies'::regclass AND contype = 'c'
  AND position('reviewed_by <> proposed_by' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE nursing_task_policies DROP CONSTRAINT %I', n);
END $names$;
ALTER TABLE nursing_task_policies ADD CONSTRAINT nursing_task_policy_second_person
 CHECK (reviewed_by IS NULL OR reviewed_by <> proposed_by OR single_person_allowed);
COMMIT;
