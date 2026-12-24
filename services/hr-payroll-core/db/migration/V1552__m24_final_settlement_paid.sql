-- M24 V1552 (additive): the payment of an approved final settlement. The settlement itself stays final (V528); the payment is one row beside it.
-- The amount is typed, because the settlement is worked out before tax: never more than that. Nobody pays a settlement they entered or their own.
BEGIN;
CREATE TABLE medicuria_hr.final_settlement_payments(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, settlement_id uuid NOT NULL, staff_id uuid NOT NULL,
 amount numeric(18,4) NOT NULL CHECK(amount>0),
 paid_on date NOT NULL, reference varchar(120) NOT NULL CHECK(length(btrim(reference))>0),
 paid_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,settlement_id),
 FOREIGN KEY(cell_id,facility_id,settlement_id) REFERENCES medicuria_hr.final_settlements(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id));
CREATE INDEX final_settlement_payments_staff ON medicuria_hr.final_settlement_payments(cell_id,facility_id,staff_id);

CREATE FUNCTION medicuria_hr.guard_settlement_payment() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'm24_immutable_record: the payment of a settlement is only added' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF current_user='medicuria_hr_runtime' AND NEW.paid_by IS DISTINCT FROM medicuria_hr.session_actor() THEN
  RAISE EXCEPTION 'm24_maker_checker: paid_by must be the authenticated actor' USING ERRCODE='insufficient_privilege'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_hr.final_settlements f WHERE f.id=NEW.settlement_id AND f.staff_id=NEW.staff_id AND f.status='APPROVED'
    AND f.entered_by<>NEW.paid_by AND NEW.amount<=f.total_before_tax) THEN
  RAISE EXCEPTION 'm24_invalid_transition: the payment does not fit the approved settlement' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_hr.guard_settlement_payment() FROM PUBLIC;
CREATE TRIGGER settlement_payment_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.final_settlement_payments
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.guard_settlement_payment();
CREATE TRIGGER settlement_payment_not_own BEFORE INSERT ON medicuria_hr.final_settlement_payments
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.refuse_decider_is_subject('paid_by');

ALTER TABLE medicuria_hr.final_settlement_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_hr.final_settlement_payments FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_hr.final_settlement_payments FROM PUBLIC;
CREATE POLICY hr_scoped_access ON medicuria_hr.final_settlement_payments FOR ALL TO medicuria_hr_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_hr.final_settlement_payments TO medicuria_hr_runtime;
DO $fence$
BEGIN
 IF to_regprocedure('medicuria_hr_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_hr_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
