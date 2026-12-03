-- M24 V007: a finalised payroll changes only through an auditable adjustment.
-- Apply with the DATABASE MIGRATION role after V006. No existing payroll, attendance or adjustment value is rewritten.
-- A correction names the approved run it corrects and is paid in a later open period, after approval by a second person.
BEGIN;
ALTER TABLE medicuria_hr.pay_adjustments ADD COLUMN corrects_run_id uuid,
 ADD CONSTRAINT adj_corrects_run FOREIGN KEY(cell_id,facility_id,corrects_run_id) REFERENCES medicuria_hr.payroll_runs(cell_id,facility_id,id);
CREATE INDEX pay_adjustments_corrects ON medicuria_hr.pay_adjustments(cell_id,facility_id,corrects_run_id) WHERE corrects_run_id IS NOT NULL;

CREATE FUNCTION medicuria_hr.protect_adjustment() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: pay adjustments are never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='UPDATE' THEN
  IF OLD.status<>'REQUESTED' OR (NEW.id,NEW.cell_id,NEW.facility_id,NEW.period_id,NEW.staff_id,NEW.kind,NEW.amount,NEW.reason,NEW.requested_by,NEW.created_at,NEW.corrects_run_id)
     IS DISTINCT FROM (OLD.id,OLD.cell_id,OLD.facility_id,OLD.period_id,OLD.staff_id,OLD.kind,OLD.amount,OLD.reason,OLD.requested_by,OLD.created_at,OLD.corrects_run_id) THEN
   RAISE EXCEPTION 'm24_immutable_record: a pay adjustment is decided once and its content never changes' USING ERRCODE='integrity_constraint_violation'; END IF;
 END IF;
 IF NEW.corrects_run_id IS NOT NULL AND NEW.status<>'REJECTED' THEN
  -- serialises with a reversal of the corrected run
  PERFORM 1 FROM medicuria_hr.payroll_runs r WHERE (r.cell_id,r.facility_id,r.id)=(NEW.cell_id,NEW.facility_id,NEW.corrects_run_id) FOR SHARE;
  PERFORM 1 FROM medicuria_hr.payroll_runs r
   JOIN medicuria_hr.pay_periods o ON (o.cell_id,o.facility_id,o.id)=(r.cell_id,r.facility_id,r.period_id)
   JOIN medicuria_hr.pay_periods n ON (n.cell_id,n.facility_id,n.id)=(NEW.cell_id,NEW.facility_id,NEW.period_id)
   JOIN medicuria_hr.payroll_lines l ON (l.cell_id,l.facility_id,l.run_id,l.staff_id)=(r.cell_id,r.facility_id,r.id,NEW.staff_id)
   WHERE (r.cell_id,r.facility_id,r.id)=(NEW.cell_id,NEW.facility_id,NEW.corrects_run_id) AND r.status IN ('APPROVED','RECONCILED')
    AND n.status='OPEN' AND n.period_start>o.period_end AND (n.employer_code,n.country_code,n.currency)=(o.employer_code,o.country_code,o.currency);
  IF NOT FOUND THEN
   RAISE EXCEPTION 'm24_invalid_correction: a correction names an approved earlier run that paid the employee, and is posted in a later open period' USING ERRCODE='integrity_constraint_violation'; END IF;
 END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER pay_adjustments_02_protect BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.pay_adjustments
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_adjustment();

-- Reversing a run that a live correction refers to would pay the corrected amount twice.
CREATE FUNCTION medicuria_hr.keep_corrected_run() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_hr.pay_adjustments x WHERE (x.cell_id,x.facility_id,x.corrects_run_id)=(NEW.cell_id,NEW.facility_id,NEW.id) AND x.status<>'REJECTED') THEN
  RAISE EXCEPTION 'm24_reversal_requires_correction: run % already has a correction',NEW.id USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER payroll_runs_04_keep_corrected BEFORE UPDATE ON medicuria_hr.payroll_runs
 FOR EACH ROW WHEN (NEW.status='REVERSED' AND OLD.status<>'REVERSED') EXECUTE FUNCTION medicuria_hr.keep_corrected_run();
COMMIT;
