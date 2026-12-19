-- M24 V522 (additive): salary grades and steps. A grade (code, English and French name, base salary, amount per step) is
-- PROPOSED by one person and APPROVED or REJECTED by a different person. A change to an approved grade is a new proposal that
-- supersedes it; on approval the old row becomes SUPERSEDED in the same transaction, so history is added to, never edited.
-- The highest step is the facility setting pay_grade_max_step, stamped on the row. Apply after V521.
BEGIN;
CREATE TABLE medicuria_hr.pay_grades(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 code varchar(16) NOT NULL CHECK(code ~ '^[A-Z0-9_-]{1,16}$'),
 name_en varchar(80) NOT NULL CHECK(length(btrim(name_en)) BETWEEN 1 AND 80),
 name_fr varchar(80) NOT NULL CHECK(length(btrim(name_fr)) BETWEEN 1 AND 80),
 base_amount numeric(20,4) NOT NULL CHECK(base_amount>0),
 step_amount numeric(20,4) NOT NULL CHECK(step_amount>=0),
 max_step int NOT NULL CHECK(max_step BETWEEN 0 AND 40),
 supersedes_id uuid,
 reason varchar(300),
 status varchar(10) NOT NULL CHECK(status IN ('PROPOSED','APPROVED','REJECTED','SUPERSEDED')),
 requested_by uuid NOT NULL, decided_by uuid, decided_at timestamptz, decision_note varchar(300),
 version bigint NOT NULL CHECK(version>=1), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,supersedes_id) REFERENCES medicuria_hr.pay_grades(cell_id,facility_id,id),
 CONSTRAINT grade_checker_independent CHECK(decided_by IS NULL OR decided_by<>requested_by),
 CONSTRAINT grade_decided CHECK((status='PROPOSED')=(decided_by IS NULL)));
CREATE UNIQUE INDEX one_approved_grade_per_code ON medicuria_hr.pay_grades(cell_id,facility_id,code) WHERE status='APPROVED';
CREATE UNIQUE INDEX one_open_grade_proposal_per_code ON medicuria_hr.pay_grades(cell_id,facility_id,code) WHERE status='PROPOSED';
CREATE INDEX pay_grades_supersedes ON medicuria_hr.pay_grades(cell_id,facility_id,supersedes_id);
CREATE TRIGGER pay_grade_maker_checker BEFORE INSERT OR UPDATE ON medicuria_hr.pay_grades
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.bind_maker_checker('requested_by','decided_by');
CREATE FUNCTION medicuria_hr.protect_pay_grade() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: grades are never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'PROPOSED' THEN RAISE EXCEPTION 'm24_invalid_transition: a grade starts PROPOSED' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF (NEW.id,NEW.cell_id,NEW.facility_id,NEW.code,NEW.name_en,NEW.name_fr,NEW.base_amount,NEW.step_amount,NEW.max_step,NEW.supersedes_id,NEW.reason,NEW.requested_by,NEW.created_at)
    IS DISTINCT FROM (OLD.id,OLD.cell_id,OLD.facility_id,OLD.code,OLD.name_en,OLD.name_fr,OLD.base_amount,OLD.step_amount,OLD.max_step,OLD.supersedes_id,OLD.reason,OLD.requested_by,OLD.created_at)
 THEN RAISE EXCEPTION 'm24_immutable_record: a grade''s content is immutable; propose a change' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status<>OLD.status AND NOT ((OLD.status='PROPOSED' AND NEW.status IN ('APPROVED','REJECTED')) OR (OLD.status='APPROVED' AND NEW.status='SUPERSEDED'))
 THEN RAISE EXCEPTION 'm24_invalid_transition: grade % -> %',OLD.status,NEW.status USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status<>'PROPOSED' AND (NEW.decided_by,NEW.decided_at,NEW.decision_note) IS DISTINCT FROM (OLD.decided_by,OLD.decided_at,OLD.decision_note)
 THEN RAISE EXCEPTION 'm24_immutable_record: a decision is final' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status IN ('REJECTED','SUPERSEDED') AND NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'm24_immutable_record: a closed grade is final' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER pay_grade_protect BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.pay_grades
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_pay_grade();
REVOKE ALL ON FUNCTION medicuria_hr.protect_pay_grade() FROM PUBLIC;
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['pay_grades'] LOOP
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
