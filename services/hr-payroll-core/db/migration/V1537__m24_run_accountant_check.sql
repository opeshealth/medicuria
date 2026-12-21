-- MEDICURIA M24 V1537: the accountant's check of a payroll run (drawing 11-payroll.html: the officer sends to the accountant, the accountant
-- "Checked: send to director", the director approves). The number of steps is the hospital setting pay_run_approval_steps (2 or 3, drawn
-- default 3); it is stamped on the run when it is sent, so a later change of the setting never alters a run already on its way.
-- The run status stays SUBMITTED while the check is recorded (no new status: every existing reader, index and transition rule is unchanged);
-- "with the director" is SUBMITTED with checked_by set. The database refuses, like V002 does for the other decisions:
--   * a check recorded by anybody but the signed-in actor, by the preparer or by the sender, or on a run that is not SUBMITTED,
--   * a recorded check that is changed afterwards,
--   * an approval of a 3-step run with no check, or by the person who checked it.
-- Additive: three nullable columns, two CHECKs and one trigger. Rows written before V1537 have approval_steps NULL and keep their one decision.
-- Runs on payroll_runs keep their existing row-level security, grants and maker-checker triggers.
BEGIN;

ALTER TABLE medicuria_hr.payroll_runs
 ADD COLUMN approval_steps int CHECK(approval_steps IN (2,3)),        -- setting pay_run_approval_steps, stamped when sent
 ADD COLUMN checked_by uuid, ADD COLUMN checked_at timestamptz;
ALTER TABLE medicuria_hr.payroll_runs
 ADD CONSTRAINT run_check_consistent CHECK((checked_by IS NULL)=(checked_at IS NULL)) NOT VALID,
 ADD CONSTRAINT run_approver_not_checker CHECK(approved_by IS NULL OR checked_by IS NULL OR approved_by<>checked_by) NOT VALID;

CREATE FUNCTION medicuria_hr.bind_run_check() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE actor uuid;
BEGIN
 IF current_user <> 'medicuria_hr_runtime' THEN RETURN NEW; END IF;
 IF OLD.checked_by IS NOT NULL AND (NEW.checked_by IS DISTINCT FROM OLD.checked_by OR NEW.checked_at IS DISTINCT FROM OLD.checked_at) THEN
  RAISE EXCEPTION 'm24_maker_checker: a recorded run check is immutable' USING ERRCODE='insufficient_privilege'; END IF;
 IF OLD.approval_steps IS NOT NULL AND NEW.approval_steps IS DISTINCT FROM OLD.approval_steps THEN
  RAISE EXCEPTION 'm24_maker_checker: approval steps are stamped once' USING ERRCODE='insufficient_privilege'; END IF;
 actor := medicuria_hr.session_actor();
 IF OLD.checked_by IS NULL AND NEW.checked_by IS NOT NULL THEN
  IF OLD.status<>'SUBMITTED' OR NEW.status<>'SUBMITTED' OR NEW.approval_steps IS DISTINCT FROM 3 THEN
   RAISE EXCEPTION 'm24_invalid_transition: only a sent 3-step run is checked' USING ERRCODE='integrity_constraint_violation'; END IF;
  IF actor IS NULL OR NEW.checked_by IS DISTINCT FROM actor OR actor = NEW.prepared_by OR actor IS NOT DISTINCT FROM NEW.submitted_by THEN
   RAISE EXCEPTION 'm24_maker_checker: a run is checked by an independent authenticated actor' USING ERRCODE='insufficient_privilege'; END IF;
 END IF;
 IF NEW.status='APPROVED' AND OLD.status='SUBMITTED' AND NEW.approval_steps=3 AND NEW.checked_by IS NULL THEN
  RAISE EXCEPTION 'm24_maker_checker: the accountant checks this run before the director approves it' USING ERRCODE='insufficient_privilege'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER payroll_runs_05_bind_check BEFORE UPDATE ON medicuria_hr.payroll_runs FOR EACH ROW EXECUTE FUNCTION medicuria_hr.bind_run_check();

COMMIT;
