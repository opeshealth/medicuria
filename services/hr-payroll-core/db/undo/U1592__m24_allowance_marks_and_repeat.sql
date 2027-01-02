-- M24 U1592 - takes V1592 back. Run by a person, never by the migrator, after the earlier HR service runs again.
-- Lost: the tax and CNPS marks of allowances, and the later months of repeating ones: give those allowances again month by month.
-- Pay rates of the old meaning carry pay runs again. The migrator's list still names V1592 afterwards: remove that line by hand.
BEGIN;
SET LOCAL lock_timeout='15s';
DROP TRIGGER payroll_runs_06_rates_today ON medicuria_hr.payroll_runs;
DROP TRIGGER payroll_runs_05_rates_today ON medicuria_hr.payroll_runs;
DROP FUNCTION medicuria_hr.refuse_old_pay_rates();
DROP FUNCTION medicuria_hr.rule_set_old_meaning(text,jsonb);
DROP TRIGGER allowance_type_cnps_mark ON medicuria_hr.allowance_types;
DROP FUNCTION medicuria_hr.allowance_cnps_mark_fixed();
DROP TRIGGER pay_adjustments_decider_not_subject ON medicuria_hr.pay_adjustments;
CREATE TRIGGER pay_adjustments_decider_not_subject BEFORE UPDATE ON medicuria_hr.pay_adjustments
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.refuse_decider_is_subject('approved_by');
CREATE OR REPLACE FUNCTION medicuria_hr.protect_adjustment() RETURNS trigger LANGUAGE plpgsql AS $t$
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
DROP TRIGGER pay_adjustments_01_allowance_marks ON medicuria_hr.pay_adjustments;
DROP FUNCTION medicuria_hr.allowance_marks();
ALTER TABLE medicuria_hr.pay_adjustments DROP CONSTRAINT adj_stop_in_time, DROP CONSTRAINT adj_stop_whole, DROP CONSTRAINT adj_only_allowances, DROP CONSTRAINT adj_allowance_type,
 DROP COLUMN allowance_type_id, DROP COLUMN taxable, DROP COLUMN cnps_counted, DROP COLUMN repeat_until, DROP COLUMN repeat_stopped_from, DROP COLUMN stopped_by, DROP COLUMN stopped_at;
ALTER TABLE medicuria_hr.allowance_types DROP COLUMN cnps_counted;
COMMIT;
