-- M24 V1561 (additive): what a final settlement holds of a debt is not free for a pay run or a repayment by hand. Same rule as OpenDebts.java,
-- so it cannot be bypassed. Works with the rule of 25 December (an advance never handed over is not in debtsTaken, so nothing is held for it);
-- the approval of a settlement still records its repayments, because the row is APPROVED before they are added. Apply after V1560; undo: U1561.
-- No row is changed. The two trigger functions are those of V1550 with one more term.
BEGIN;
CREATE FUNCTION medicuria_hr.advance_in_settlements(p_advance uuid) RETURNS numeric LANGUAGE sql STABLE SET search_path=pg_catalog AS $f$
 SELECT coalesce((SELECT sum(CASE WHEN f.rules->'debtsTaken' IS NOT NULL THEN coalesce((f.rules->'debtsTaken'->>v.id::text)::numeric,0) ELSE greatest(0,v.total_amount-coalesce((SELECT sum(q.amount) FROM medicuria_hr.pay_advance_repayments q WHERE q.advance_id=v.id AND q.run_id IS NULL AND q.created_at<f.created_at),0)-coalesce((SELECT sum(d.amount) FROM medicuria_hr.pay_advance_deductions d JOIN medicuria_hr.payroll_runs r ON r.id=d.run_id WHERE d.advance_id=v.id AND d.created_at<f.created_at AND r.status NOT IN ('REJECTED','REVERSED')),0)) END) FROM medicuria_hr.final_settlements f WHERE f.staff_id=v.staff_id AND (f.status IN ('ENTERED','CHECKED') OR f.status='APPROVED' AND f.rules->'debtsTaken' IS NULL) AND (f.rules->'debtsTaken' IS NOT NULL OR f.advances_owed>0 AND v.decided_at<f.created_at)),0)
  FROM medicuria_hr.pay_advances v WHERE v.id=p_advance
$f$;
REVOKE ALL ON FUNCTION medicuria_hr.advance_in_settlements(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_hr.advance_in_settlements(uuid) TO medicuria_hr_runtime;

CREATE OR REPLACE FUNCTION medicuria_hr.protect_pay_advance_deduction() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE adv record; paid numeric; run_status text;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'm24_immutable_record: deductions of a run are only ever added' USING ERRCODE='integrity_constraint_violation'; END IF;
 SELECT status,total_amount,first_month INTO adv FROM medicuria_hr.pay_advances WHERE id=NEW.advance_id FOR UPDATE;
 SELECT status INTO run_status FROM medicuria_hr.payroll_runs WHERE id=NEW.run_id;
 IF adv.status IS DISTINCT FROM 'APPROVED' OR run_status IS DISTINCT FROM 'CALCULATED' OR NEW.repay_month<adv.first_month THEN
  RAISE EXCEPTION 'm24_invalid_transition: a new run takes from an approved debt, from its first month' USING ERRCODE='integrity_constraint_violation'; END IF;
 SELECT coalesce(sum(amount),0) INTO paid FROM medicuria_hr.pay_advance_repayments WHERE advance_id=NEW.advance_id;
 IF paid+medicuria_hr.advance_in_open_runs(NEW.advance_id)+medicuria_hr.advance_in_settlements(NEW.advance_id)+NEW.amount>adv.total_amount THEN
  RAISE EXCEPTION 'm24_invalid_transition: the run takes more than is owed' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;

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
   OR (NEW.run_id IS NULL AND paid+medicuria_hr.advance_in_open_runs(NEW.advance_id)+medicuria_hr.advance_in_settlements(NEW.advance_id)+NEW.amount>adv.total_amount)
 THEN RAISE EXCEPTION 'm24_invalid_transition: repayment exceeds what is left' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
COMMIT;
