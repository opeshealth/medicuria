-- MEDICURIA V1542 (M03) - whether the triage priorities need a second person is the hospital's choice.
-- Until now the person who proposed the priorities could never put them in force or reject them (V035). The rule triage.priority_policy_second_person is ON by
-- default, as before. Off: the person who proposed may also decide, when they hold that right. The row keeps both names.
-- The database stamps the rule on the decision, always from the hospital's setting and never from what the writer sent; the check reads the stamp.
-- Unchanged: the system never invents a priority, a source is always cited, a decided version never changes. No stored row changes. Grants: none needed. Undo: U1542.
BEGIN;
-- The catalogue is read as it stands and written again with the rule added, so a rule of another file is never lost, whatever the order.
CREATE TEMPORARY TABLE rules_before_v1542 ON COMMIT DROP AS SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue();
DO $add$
DECLARE body text;
BEGIN
 SELECT string_agg(format('(%L, %s)', rule_key, CASE WHEN default_on THEN 'true' ELSE 'false' END), E',\n  ' ORDER BY n) INTO STRICT body FROM (
  SELECT rule_key, default_on, row_number() OVER () AS n FROM rules_before_v1542 WHERE rule_key NOT IN ('triage.priority_policy_second_person')
  UNION ALL VALUES ('triage.priority_policy_second_person', true, 100000)) x;
 EXECUTE 'CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS '
  || quote_literal(E'\n VALUES\n  ' || body || E'\n');
END
$add$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
DO $same$
BEGIN
 IF EXISTS (SELECT rule_key, default_on FROM rules_before_v1542 EXCEPT SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue()) THEN
  RAISE EXCEPTION 'V1542 would drop or change a workflow rule';
 END IF;
END
$same$;

ALTER TABLE triage_acuity_policy_versions ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN triage_acuity_policy_versions.single_person_allowed IS 'True when the rule triage.priority_policy_second_person was off at the decision (V1542)';
-- Stamps the rule when a proposed version is decided; at every other step the stamp stays as it was.
CREATE FUNCTION triage_acuity_policy_rule_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 IF TG_OP = 'INSERT' THEN NEW.single_person_allowed := false; RETURN NEW; END IF;
 NEW.single_person_allowed := OLD.single_person_allowed;
 IF OLD.status = 'PROPOSED' AND NEW.status IN ('ACTIVE','REJECTED') THEN
  NEW.single_person_allowed := NOT clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'triage.priority_policy_second_person');
 END IF;
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION triage_acuity_policy_rule_stamp() FROM PUBLIC;
CREATE TRIGGER a_triage_acuity_policy_rule_stamp BEFORE INSERT OR UPDATE ON triage_acuity_policy_versions FOR EACH ROW EXECUTE FUNCTION triage_acuity_policy_rule_stamp();

-- The V035 check has no name of its own: it is found by what it says. The new one adds the hospital's rule.
DO $names$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'triage_acuity_policy_versions'::regclass AND contype = 'c'
  AND position('reviewed_by <> proposed_by' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE triage_acuity_policy_versions DROP CONSTRAINT %I', n);
END $names$;
ALTER TABLE triage_acuity_policy_versions ADD CONSTRAINT triage_acuity_policy_second_person
 CHECK (reviewed_by IS NULL OR reviewed_by <> proposed_by OR single_person_allowed);
COMMIT;
