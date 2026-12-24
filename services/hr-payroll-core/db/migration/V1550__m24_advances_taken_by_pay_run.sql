-- M24 V1550 (additive): a pay run takes the month's part of advances, court orders, dues and loans.
-- pay_advance_deductions: what a calculated run takes, one row per debt; rows are only added. A refused or reversed run took nothing.
-- The repayment itself is recorded when the run is RECONCILED (the money is confirmed, so it can no longer be reversed) and names its run.
-- Finished runs are not touched: a run calculated before this file has no rows here.
BEGIN;
CREATE TABLE medicuria_hr.pay_advance_deductions(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, run_id uuid NOT NULL, advance_id uuid NOT NULL,
 repay_month date NOT NULL CHECK(extract(day FROM repay_month)=1),
 amount numeric(18,4) NOT NULL CHECK(amount>0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,run_id,advance_id),
 FOREIGN KEY(cell_id,facility_id,run_id) REFERENCES medicuria_hr.payroll_runs(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,advance_id) REFERENCES medicuria_hr.pay_advances(cell_id,facility_id,id));
CREATE INDEX pay_advance_deductions_advance ON medicuria_hr.pay_advance_deductions(cell_id,facility_id,advance_id);

-- What runs still on their way take from a debt. A reconciled run is counted by its repayment row instead.
CREATE FUNCTION medicuria_hr.advance_in_open_runs(p_advance uuid) RETURNS numeric LANGUAGE sql STABLE SET search_path=pg_catalog AS $f$
 SELECT coalesce(sum(d.amount),0) FROM medicuria_hr.pay_advance_deductions d JOIN medicuria_hr.payroll_runs r ON r.id=d.run_id
  WHERE d.advance_id=p_advance AND r.status IN ('CALCULATED','SUBMITTED','APPROVED')
$f$;
REVOKE ALL ON FUNCTION medicuria_hr.advance_in_open_runs(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_hr.advance_in_open_runs(uuid) TO medicuria_hr_runtime;

CREATE FUNCTION medicuria_hr.protect_pay_advance_deduction() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE adv record; paid numeric; run_status text;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'm24_immutable_record: deductions of a run are only ever added' USING ERRCODE='integrity_constraint_violation'; END IF;
 SELECT status,total_amount,first_month INTO adv FROM medicuria_hr.pay_advances WHERE id=NEW.advance_id FOR UPDATE;
 SELECT status INTO run_status FROM medicuria_hr.payroll_runs WHERE id=NEW.run_id;
 IF adv.status IS DISTINCT FROM 'APPROVED' OR run_status IS DISTINCT FROM 'CALCULATED' OR NEW.repay_month<adv.first_month THEN
  RAISE EXCEPTION 'm24_invalid_transition: a new run takes from an approved debt, from its first month' USING ERRCODE='integrity_constraint_violation'; END IF;
 SELECT coalesce(sum(amount),0) INTO paid FROM medicuria_hr.pay_advance_repayments WHERE advance_id=NEW.advance_id;
 IF paid+medicuria_hr.advance_in_open_runs(NEW.advance_id)+NEW.amount>adv.total_amount THEN
  RAISE EXCEPTION 'm24_invalid_transition: the run takes more than is owed' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.protect_pay_advance_deduction() FROM PUBLIC;
CREATE TRIGGER pay_advance_deduction_protect BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.pay_advance_deductions
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_pay_advance_deduction();

ALTER TABLE medicuria_hr.pay_advance_repayments ADD COLUMN run_id uuid,
 ADD CONSTRAINT repayment_run FOREIGN KEY(cell_id,facility_id,run_id) REFERENCES medicuria_hr.payroll_runs(cell_id,facility_id,id);
CREATE INDEX pay_advance_repayments_run ON medicuria_hr.pay_advance_repayments(cell_id,facility_id,run_id) WHERE run_id IS NOT NULL;

-- V526's rules stay. New: a repayment by a run equals what that reconciled run took, and counts even when the debt was stopped meanwhile
-- (the money did leave the pay); one entered by hand may not use what an open run is already taking.
CREATE OR REPLACE FUNCTION medicuria_hr.protect_pay_advance_repayment() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE adv record; paid numeric;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'm24_immutable_record: repayments are only ever added' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF current_user='medicuria_hr_runtime' AND NEW.recorded_by::text IS DISTINCT FROM medicuria_hr.session_actor()::text
 THEN RAISE EXCEPTION 'm24_maker_checker: recorded_by must be the authenticated actor' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT status,total_amount,first_month INTO adv FROM medicuria_hr.pay_advances WHERE id=NEW.advance_id FOR UPDATE;
 IF adv.status IS DISTINCT FROM 'APPROVED' AND NOT (NEW.run_id IS NOT NULL AND adv.status='STOPPED')
 THEN RAISE EXCEPTION 'm24_invalid_transition: repayment needs an APPROVED advance' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.repay_month<adv.first_month THEN RAISE EXCEPTION 'm24_invalid_transition: repayment before the first month' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.run_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM medicuria_hr.pay_advance_deductions d JOIN medicuria_hr.payroll_runs r ON r.id=d.run_id
   WHERE d.run_id=NEW.run_id AND d.advance_id=NEW.advance_id AND d.repay_month=NEW.repay_month AND d.amount=NEW.amount AND r.status='RECONCILED')
 THEN RAISE EXCEPTION 'm24_invalid_transition: the repayment is not what this run took' USING ERRCODE='integrity_constraint_violation'; END IF;
 SELECT coalesce(sum(amount),0) INTO paid FROM medicuria_hr.pay_advance_repayments WHERE advance_id=NEW.advance_id;
 IF paid+NEW.amount>adv.total_amount OR NEW.left_after<>adv.total_amount-paid-NEW.amount
   OR (NEW.run_id IS NULL AND paid+medicuria_hr.advance_in_open_runs(NEW.advance_id)+NEW.amount>adv.total_amount)
 THEN RAISE EXCEPTION 'm24_invalid_transition: repayment exceeds what is left' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;

ALTER TABLE medicuria_hr.pay_advance_deductions ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_hr.pay_advance_deductions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_hr.pay_advance_deductions FROM PUBLIC;
CREATE POLICY hr_scoped_access ON medicuria_hr.pay_advance_deductions FOR ALL TO medicuria_hr_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_hr.pay_advance_deductions TO medicuria_hr_runtime;
DO $fence$
BEGIN
 IF to_regprocedure('medicuria_hr_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_hr_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
