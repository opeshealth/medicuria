-- M24 V737 (additive): a person's salary grade and step (9-hr.html staff file "Grade", 11-payroll.html grade grid).
-- One person PROPOSES the grade and step for a member of staff from a date; a DIFFERENT person APPROVES or REJECTS it. Nobody
-- proposes or approves their own grade (the person's user_ref is neither maker nor checker). On approval the earlier approved
-- assignment of that person becomes SUPERSEDED in the same transaction, so the history is added to, never edited or deleted.
-- The step may not exceed the grade's max_step (checked here as well as in Java). Apply after V736.
BEGIN;
CREATE TABLE medicuria_hr.staff_grade_assignments(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 staff_id uuid NOT NULL, grade_id uuid NOT NULL,
 step int NOT NULL CHECK(step BETWEEN 0 AND 40),
 effective_from date NOT NULL,
 reason varchar(300) CHECK(reason IS NULL OR length(btrim(reason)) BETWEEN 1 AND 300),
 supersedes_id uuid,
 status varchar(10) NOT NULL CHECK(status IN ('PROPOSED','APPROVED','REJECTED','SUPERSEDED')),
 requested_by uuid NOT NULL, decided_by uuid, decided_at timestamptz, decision_note varchar(300),
 version bigint NOT NULL CHECK(version>=1), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,grade_id) REFERENCES medicuria_hr.pay_grades(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,supersedes_id) REFERENCES medicuria_hr.staff_grade_assignments(cell_id,facility_id,id),
 CONSTRAINT grade_assignment_checker_independent CHECK(decided_by IS NULL OR decided_by<>requested_by),
 CONSTRAINT grade_assignment_decided CHECK((status='PROPOSED')=(decided_by IS NULL)));
CREATE UNIQUE INDEX one_open_grade_assignment ON medicuria_hr.staff_grade_assignments(cell_id,facility_id,staff_id) WHERE status='PROPOSED';
CREATE UNIQUE INDEX one_current_grade_assignment ON medicuria_hr.staff_grade_assignments(cell_id,facility_id,staff_id) WHERE status='APPROVED';
CREATE TRIGGER staff_grade_assignment_maker_checker BEFORE INSERT OR UPDATE ON medicuria_hr.staff_grade_assignments
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.bind_maker_checker('requested_by','decided_by');
CREATE FUNCTION medicuria_hr.protect_staff_grade_assignment() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE holder uuid; top int;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: grade assignments are never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 SELECT s.user_ref INTO holder FROM medicuria_hr.staff s WHERE (s.cell_id,s.facility_id,s.id)=(NEW.cell_id,NEW.facility_id,NEW.staff_id);
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'PROPOSED' THEN RAISE EXCEPTION 'm24_invalid_transition: a grade assignment starts PROPOSED' USING ERRCODE='integrity_constraint_violation'; END IF;
  IF holder IS NOT NULL AND NEW.requested_by=holder THEN RAISE EXCEPTION 'm24_maker_checker: nobody proposes their own grade' USING ERRCODE='insufficient_privilege'; END IF;
  SELECT g.max_step INTO top FROM medicuria_hr.pay_grades g WHERE (g.cell_id,g.facility_id,g.id)=(NEW.cell_id,NEW.facility_id,NEW.grade_id);
  IF top IS NULL OR NEW.step>top THEN RAISE EXCEPTION 'm24_invalid_step: step above the grade''s highest step' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF (NEW.id,NEW.cell_id,NEW.facility_id,NEW.staff_id,NEW.grade_id,NEW.step,NEW.effective_from,NEW.reason,NEW.supersedes_id,NEW.requested_by,NEW.created_at)
    IS DISTINCT FROM (OLD.id,OLD.cell_id,OLD.facility_id,OLD.staff_id,OLD.grade_id,OLD.step,OLD.effective_from,OLD.reason,OLD.supersedes_id,OLD.requested_by,OLD.created_at)
 THEN RAISE EXCEPTION 'm24_immutable_record: a grade assignment''s content is immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status<>OLD.status AND NOT ((OLD.status='PROPOSED' AND NEW.status IN ('APPROVED','REJECTED')) OR (OLD.status='APPROVED' AND NEW.status='SUPERSEDED'))
 THEN RAISE EXCEPTION 'm24_invalid_transition: grade assignment % -> %',OLD.status,NEW.status USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='PROPOSED' AND NEW.decided_by IS NOT NULL AND holder IS NOT NULL AND NEW.decided_by=holder
 THEN RAISE EXCEPTION 'm24_maker_checker: nobody approves their own grade' USING ERRCODE='insufficient_privilege'; END IF;
 IF OLD.status<>'PROPOSED' AND (NEW.decided_by,NEW.decided_at,NEW.decision_note) IS DISTINCT FROM (OLD.decided_by,OLD.decided_at,OLD.decision_note)
 THEN RAISE EXCEPTION 'm24_immutable_record: a decision is final' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status IN ('REJECTED','SUPERSEDED') AND NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'm24_immutable_record: a closed grade assignment is final' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER staff_grade_assignment_protect BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.staff_grade_assignments
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_staff_grade_assignment();
REVOKE ALL ON FUNCTION medicuria_hr.protect_staff_grade_assignment() FROM PUBLIC;
ALTER TABLE medicuria_hr.staff_grade_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_hr.staff_grade_assignments FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_hr.staff_grade_assignments FROM PUBLIC;
CREATE POLICY hr_scoped_access ON medicuria_hr.staff_grade_assignments FOR ALL TO medicuria_hr_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_hr.staff_grade_assignments TO medicuria_hr_runtime;
COMMIT;
