-- M24 V529 (additive): pay questions. A staff member asks about one month's pay (or payroll records it for them); a payroll officer who is
-- not the asker answers once. The question and the answer are never edited or deleted.
BEGIN;
CREATE TABLE medicuria_hr.pay_questions(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, staff_id uuid NOT NULL,
 pay_month date NOT NULL CHECK(extract(day FROM pay_month)=1),
 question varchar(1000) NOT NULL CHECK(length(btrim(question)) BETWEEN 3 AND 1000),
 status varchar(8) NOT NULL CHECK(status IN ('OPEN','ANSWERED')),
 asked_by uuid NOT NULL, answer varchar(2000) CHECK(answer IS NULL OR length(btrim(answer)) BETWEEN 2 AND 2000),
 answered_by uuid, answered_at timestamptz,
 version bigint NOT NULL CHECK(version>=1), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id),
 CONSTRAINT question_answerer_independent CHECK(answered_by IS NULL OR answered_by<>asked_by),
 CONSTRAINT question_answered CHECK((status='ANSWERED')=(answered_by IS NOT NULL) AND (answered_by IS NULL)=(answer IS NULL)));
CREATE INDEX pay_questions_staff ON medicuria_hr.pay_questions(cell_id,facility_id,staff_id,status);
CREATE TRIGGER pay_question_maker_checker BEFORE INSERT OR UPDATE ON medicuria_hr.pay_questions
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.bind_maker_checker('asked_by','answered_by');
CREATE FUNCTION medicuria_hr.protect_pay_question() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: pay questions are never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'OPEN' THEN RAISE EXCEPTION 'm24_invalid_transition: a question starts OPEN' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF (NEW.id,NEW.cell_id,NEW.facility_id,NEW.staff_id,NEW.pay_month,NEW.question,NEW.asked_by,NEW.created_at)
    IS DISTINCT FROM (OLD.id,OLD.cell_id,OLD.facility_id,OLD.staff_id,OLD.pay_month,OLD.question,OLD.asked_by,OLD.created_at)
 THEN RAISE EXCEPTION 'm24_immutable_record: a question is immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='ANSWERED' AND NEW IS DISTINCT FROM OLD
 THEN RAISE EXCEPTION 'm24_immutable_record: an answer is final' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER pay_question_protect BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.pay_questions
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_pay_question();
REVOKE ALL ON FUNCTION medicuria_hr.protect_pay_question() FROM PUBLIC;
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['pay_questions'] LOOP
  EXECUTE format('ALTER TABLE medicuria_hr.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_hr.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_hr.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY hr_scoped_access ON medicuria_hr.%I FOR ALL TO medicuria_hr_runtime '||
   'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON medicuria_hr.%I TO medicuria_hr_runtime',rel);
 END LOOP;
END $rls$;
SELECT medicuria_hr_fence.m39_attach_cell_write_fence();
COMMIT;
