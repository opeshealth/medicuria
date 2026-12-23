-- MEDICURIA M24 V1546: nobody approves their own pay in a payroll run. V1536 refuses the subject for a single pay record; a run pays many
-- people, so the approver's own line is held out of that approval and waits for another authorised approver, while the rest goes through
-- (a hospital with one director is not stuck). This is a safety rule, never a hospital setting. The database refuses:
--   * an approval of a run that pays the approver without holding that person's line out, or that holds out anybody else's,
--   * an approval of the held-out line by its subject, by the approver, the preparer or the sender of the run, or by anybody but the signed-in actor,
--   * a payment instruction for a line that is still held out, and a run marked reconciled while one is,
--   * a recorded hold-out or its approval that is changed afterwards.
-- Additive: three nullable columns, checks and two triggers. Runs approved before V1546 keep held_staff_id NULL. payroll_runs and
-- payment_instructions keep their row-level security, grants and other triggers. leaving_is_own (V1539) recognises the signed-in person's own
-- staff file, a confidential one included. Only the runtime role is checked, like V002, except for the payment rule, which binds everybody.
BEGIN;

ALTER TABLE medicuria_hr.payroll_runs
 ADD COLUMN held_staff_id uuid, ADD COLUMN held_approved_by uuid, ADD COLUMN held_approved_at timestamptz;
ALTER TABLE medicuria_hr.payroll_runs
 ADD CONSTRAINT run_held_line FOREIGN KEY(cell_id,facility_id,id,held_staff_id) REFERENCES medicuria_hr.payroll_lines(cell_id,facility_id,run_id,staff_id),
 ADD CONSTRAINT run_held_consistent CHECK((held_approved_by IS NULL)=(held_approved_at IS NULL) AND (held_approved_by IS NULL OR held_staff_id IS NOT NULL)),
 ADD CONSTRAINT run_held_other_approver CHECK(held_approved_by IS NULL OR (held_approved_by<>approved_by AND held_approved_by<>prepared_by
  AND held_approved_by IS DISTINCT FROM submitted_by)),
 ADD CONSTRAINT run_held_before_reconciled CHECK(status<>'RECONCILED' OR held_staff_id IS NULL OR held_approved_by IS NOT NULL);
CREATE INDEX fkx_payroll_runs_held_staff ON medicuria_hr.payroll_runs (cell_id,facility_id,id,held_staff_id) WHERE held_staff_id IS NOT NULL;

CREATE FUNCTION medicuria_hr.bind_run_held_pay() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF current_user <> 'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 IF OLD.status='SUBMITTED' AND NEW.status='APPROVED' THEN
  IF NEW.held_approved_by IS NOT NULL OR EXISTS(SELECT 1 FROM medicuria_hr.payroll_lines l WHERE l.run_id=NEW.id
    AND medicuria_hr.leaving_is_own(l.staff_id) AND l.staff_id IS DISTINCT FROM NEW.held_staff_id)
   OR (NEW.held_staff_id IS NOT NULL AND NOT medicuria_hr.leaving_is_own(NEW.held_staff_id)) THEN
   RAISE EXCEPTION 'm24_decider_is_subject: the pay of the approver is held out of the approval of a payroll run' USING ERRCODE='insufficient_privilege'; END IF;
 ELSIF NEW.held_staff_id IS DISTINCT FROM OLD.held_staff_id THEN
  RAISE EXCEPTION 'm24_maker_checker: pay is held out only when a payroll run is approved' USING ERRCODE='insufficient_privilege';
 END IF;
 IF OLD.held_approved_by IS NOT NULL AND (NEW.held_approved_by IS DISTINCT FROM OLD.held_approved_by OR NEW.held_approved_at IS DISTINCT FROM OLD.held_approved_at) THEN
  RAISE EXCEPTION 'm24_maker_checker: a recorded approval of held-out pay is immutable' USING ERRCODE='insufficient_privilege'; END IF;
 IF OLD.held_approved_by IS NULL AND NEW.held_approved_by IS NOT NULL THEN
  IF OLD.status<>'APPROVED' OR NEW.status<>'APPROVED' THEN
   RAISE EXCEPTION 'm24_invalid_transition: held-out pay is approved on an approved run' USING ERRCODE='integrity_constraint_violation'; END IF;
  IF NEW.held_approved_by IS DISTINCT FROM medicuria_hr.session_actor() OR medicuria_hr.leaving_is_own(NEW.held_staff_id) THEN
   RAISE EXCEPTION 'm24_decider_is_subject: held-out pay is approved by another authenticated person' USING ERRCODE='insufficient_privilege'; END IF;
 END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER payroll_runs_06_held_pay BEFORE UPDATE ON medicuria_hr.payroll_runs FOR EACH ROW EXECUTE FUNCTION medicuria_hr.bind_run_held_pay();

CREATE FUNCTION medicuria_hr.refuse_held_pay_instruction() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_hr.payroll_runs r WHERE r.id=NEW.run_id AND r.held_staff_id=NEW.staff_id AND r.held_approved_by IS NULL) THEN
  RAISE EXCEPTION 'm24_own_pay_waiting: this pay waits for another approver' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER payment_instructions_04_held_pay BEFORE INSERT ON medicuria_hr.payment_instructions
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.refuse_held_pay_instruction();

COMMIT;
