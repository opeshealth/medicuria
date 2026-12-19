-- M24 V526 (additive): repayments of an approved advance or deduction, one per month, ADDED TO AND NEVER EDITED OR DELETED.
-- The row carries what was left after it; the database refuses a repayment larger than what is left, a second one for the same month,
-- or one against an advance that is not APPROVED. When nothing is left the service closes the advance (REPAID) in the same transaction.
BEGIN;
CREATE TABLE medicuria_hr.pay_advance_repayments(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, advance_id uuid NOT NULL,
 repay_month date NOT NULL CHECK(extract(day FROM repay_month)=1),
 amount numeric(18,4) NOT NULL CHECK(amount>0),
 left_after numeric(18,4) NOT NULL CHECK(left_after>=0),
 recorded_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,advance_id,repay_month),
 FOREIGN KEY(cell_id,facility_id,advance_id) REFERENCES medicuria_hr.pay_advances(cell_id,facility_id,id));
CREATE INDEX pay_advance_repayments_advance ON medicuria_hr.pay_advance_repayments(cell_id,facility_id,advance_id);
CREATE FUNCTION medicuria_hr.protect_pay_advance_repayment() RETURNS trigger LANGUAGE plpgsql AS $t$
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
CREATE TRIGGER pay_advance_repayment_protect BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.pay_advance_repayments
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_pay_advance_repayment();
REVOKE ALL ON FUNCTION medicuria_hr.protect_pay_advance_repayment() FROM PUBLIC;
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['pay_advance_repayments'] LOOP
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
