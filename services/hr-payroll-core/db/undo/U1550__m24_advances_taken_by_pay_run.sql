-- Undo of V1550. Put the earlier HR service back first: the new one reads and writes these rows with every pay run.
-- Refused once a run has taken a debt: the undo would lose why that person's pay was lower.
BEGIN;
DO $c$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_hr.pay_advance_deductions) THEN RAISE EXCEPTION 'V1550 is in use: pay runs have taken debts'; END IF;
END $c$;
CREATE OR REPLACE FUNCTION medicuria_hr.protect_pay_advance_repayment() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE adv record; paid numeric;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'm24_immutable_record: repayments are only ever added' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF current_user='medicuria_hr_runtime' AND NEW.recorded_by::text IS DISTINCT FROM medicuria_hr.session_actor()::text
 THEN RAISE EXCEPTION 'm24_maker_checker: recorded_by must be the authenticated actor' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT status,total_amount,first_month INTO adv FROM medicuria_hr.pay_advances WHERE id=NEW.advance_id FOR UPDATE;
 IF adv.status IS DISTINCT FROM 'APPROVED' THEN RAISE EXCEPTION 'm24_invalid_transition: repayment needs an APPROVED advance' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.repay_month<adv.first_month THEN RAISE EXCEPTION 'm24_invalid_transition: repayment before the first month' USING ERRCODE='integrity_constraint_violation'; END IF;
 SELECT coalesce(sum(amount),0) INTO paid FROM medicuria_hr.pay_advance_repayments WHERE advance_id=NEW.advance_id;
 IF paid+NEW.amount>adv.total_amount OR NEW.left_after<>adv.total_amount-paid-NEW.amount
 THEN RAISE EXCEPTION 'm24_invalid_transition: repayment exceeds what is left' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
DROP INDEX medicuria_hr.pay_advance_repayments_run;
ALTER TABLE medicuria_hr.pay_advance_repayments DROP CONSTRAINT repayment_run, DROP COLUMN run_id;
DROP TABLE medicuria_hr.pay_advance_deductions;
DROP FUNCTION medicuria_hr.protect_pay_advance_deduction();
DROP FUNCTION medicuria_hr.advance_in_open_runs(uuid);
COMMIT;
