-- MEDICURIA V1540 (M01) - whether joining two records of one patient needs a second person is the hospital's choice.
-- Until now the person who asked for the joining could never decide it (V023), so a hospital with one records clerk could never join a double record.
-- The rule registration.merge_second_person is ON by default, as before. Off: the person who asked may also decide, when they hold that right. The row
-- keeps who asked and who decided, and the identity event says that one person did both.
-- The database stamps the rule on the decision, always from the hospital's setting and never from what the writer sent; the check reads the stamp.
-- Unchanged: a joining is never automatic, a decided request is final, and taking a joining back (V140) always needs another person.
-- No stored row changes. Grants: none needed (the stamp is written by the database alone). Undo: U1540.
BEGIN;
-- The catalogue is read as it stands and written again with the rule added, so a rule of another file is never lost, whatever the order.
CREATE TEMPORARY TABLE rules_before_v1540 ON COMMIT DROP AS SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue();
DO $add$
DECLARE body text;
BEGIN
 SELECT string_agg(format('(%L, %s)', rule_key, CASE WHEN default_on THEN 'true' ELSE 'false' END), E',\n  ' ORDER BY n) INTO STRICT body FROM (
  SELECT rule_key, default_on, row_number() OVER () AS n FROM rules_before_v1540 WHERE rule_key <> 'registration.merge_second_person'
  UNION ALL VALUES ('registration.merge_second_person', true, 100000)) x;
 EXECUTE 'CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS '
  || quote_literal(E'\n VALUES\n  ' || body || E'\n');
END
$add$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
DO $same$
BEGIN
 IF EXISTS (SELECT rule_key, default_on FROM rules_before_v1540 EXCEPT SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue()) THEN
  RAISE EXCEPTION 'V1540 would drop or change a workflow rule';
 END IF;
END
$same$;

ALTER TABLE patient_merge_requests ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN patient_merge_requests.single_person_allowed IS 'True when the rule registration.merge_second_person was off at the decision (V1540)';
-- Stamps the rule when a waiting request is decided; at every other step the stamp stays as it was.
CREATE FUNCTION patient_merge_rule_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 IF TG_OP = 'INSERT' THEN NEW.single_person_allowed := false; RETURN NEW; END IF;
 NEW.single_person_allowed := OLD.single_person_allowed;
 IF OLD.status = 'PENDING' AND NEW.status IN ('APPROVED','REJECTED') THEN
  NEW.single_person_allowed := NOT clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'registration.merge_second_person');
 END IF;
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION patient_merge_rule_stamp() FROM PUBLIC;
CREATE TRIGGER a_patient_merge_rule_stamp BEFORE INSERT OR UPDATE ON patient_merge_requests FOR EACH ROW EXECUTE FUNCTION patient_merge_rule_stamp();

-- The V023 check "another person decides" has no name of its own: it is found by what it says. The new one adds the hospital's rule.
DO $names$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'patient_merge_requests'::regclass AND contype = 'c'
  AND position('decided_by <> requested_by' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE patient_merge_requests DROP CONSTRAINT %I', n);
END $names$;
ALTER TABLE patient_merge_requests ADD CONSTRAINT patient_merge_requests_second_person
 CHECK (decided_by IS NULL OR decided_by <> requested_by OR single_person_allowed);
COMMIT;
