-- MEDICURIA V1660 (M10) - the check of a nursing task by another person is a setting (owner order, 2 January 2027).
--   nursing.task_verification_second_person   where the task rule asks for a check, somebody other than the person who did the task gives it.
-- ON by default, as before, and protected: switching it off takes a reason and a second administrator (V1590). It changes nothing for the witness of a
-- controlled medicine or the countersignature of a dose: those are other records with their own rules.
-- The database stamps the rule in force on the task when it is checked, never what a writer sent. No stored row changes. Undo: U1660.
BEGIN;
SET LOCAL lock_timeout = '10s';
-- The catalogue is read as it stands and written again with the rule added, so a rule of another file is never lost, whatever the order.
CREATE TEMPORARY TABLE rules_before_v1660 ON COMMIT DROP AS SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue();
DO $add$
DECLARE body text;
BEGIN
 SELECT string_agg(format('(%L, %s)', rule_key, CASE WHEN default_on THEN 'true' ELSE 'false' END), E',\n  ' ORDER BY n) INTO STRICT body FROM (
  SELECT rule_key, default_on, row_number() OVER () AS n FROM rules_before_v1660 WHERE rule_key <> 'nursing.task_verification_second_person'
  UNION ALL VALUES ('nursing.task_verification_second_person', true, 100000)) x;
 EXECUTE 'CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS '
  || quote_literal(E'\n VALUES\n  ' || body || E'\n');
END
$add$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
DO $same$
BEGIN
 IF EXISTS (SELECT rule_key, default_on FROM rules_before_v1660 EXCEPT SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue()) THEN
  RAISE EXCEPTION 'V1660 would drop or change a workflow rule';
 END IF;
END
$same$;

ALTER TABLE nursing_tasks ADD COLUMN single_person_check boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN nursing_tasks.single_person_check IS 'True when the rule nursing.task_verification_second_person was off when the task was checked (V1660)';
DO $names$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'nursing_tasks'::regclass AND contype = 'c'
  AND position('verified_by <> outcome_by' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE nursing_tasks DROP CONSTRAINT %I', n);
END $names$;
ALTER TABLE nursing_tasks ADD CONSTRAINT nursing_tasks_checked_by_another
 CHECK (verified_by IS NULL OR ((verified_by <> outcome_by OR single_person_check) AND requires_verification));
CREATE FUNCTION nursing_tasks_check_rule() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'INSERT' THEN NEW.single_person_check := false; RETURN NEW; END IF;
 NEW.single_person_check := CASE WHEN OLD.verified_by IS NULL AND NEW.verified_by IS NOT NULL
  THEN NOT clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'nursing.task_verification_second_person') ELSE OLD.single_person_check END;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION nursing_tasks_check_rule() FROM PUBLIC;
CREATE TRIGGER nursing_tasks_check_rule BEFORE INSERT OR UPDATE ON nursing_tasks FOR EACH ROW EXECUTE FUNCTION nursing_tasks_check_rule();
COMMIT;
