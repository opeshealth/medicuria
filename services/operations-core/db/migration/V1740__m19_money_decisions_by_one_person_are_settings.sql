-- MEDICURIA V1740 (M19, additive): whether a money decision needs a second person is the hospital's choice, decision by decision. All ship 1 (another
-- person, as before); with 0 the same person may, when they hold the right to the step:
--   refund_needs_second_person: a refund of a payment or of a deposit.
--   invoice_cancellation_needs_second_person: the cancellation of an invoice.
--   transfer_check_needs_second_person: the check of a payment or a deposit that did not come in cash.
--   credit_exemption_needs_second_person: credit and exemption.
--   dispute_needs_second_person: the answer to a disputed invoice.
--   supplier_bill_needs_second_person: signing, approving or refusing a supplier bill. The limit for two signatures stays: they are always two people.
-- Each of these settings is itself changed by a proposal with a reason that another person approves (facility_setting_proposals, V1703).
-- The rule in force is stamped on the row at the decision, always from the setting and never from what the writer sent; the checks read the stamp.
-- No amount, no journal and no step changes; payments stay as they were recorded. Stored rows are not changed: another person decided them.
-- The earlier service keeps working: it refuses the same person in every case. Needs V1326 (hospital_setting) and V1703. Undo: U1740.
BEGIN;
SET LOCAL lock_timeout='10s';
-- Named z_: the triggers of one kind run in the order of their names, so the guard of the table has already refused a writer who sent the stamp.
CREATE FUNCTION medicuria_operations.m19_money_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE i int;
BEGIN
 -- Arguments: the setting, then the columns that name who decides.
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 FOR i IN 1..TG_NARGS-1 LOOP
  IF to_jsonb(OLD)->>TG_ARGV[i] IS NULL AND to_jsonb(NEW)->>TG_ARGV[i] IS NOT NULL THEN
   NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M19',TG_ARGV[0],1)=0;
  END IF;
 END LOOP;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m19_money_person_rule() FROM PUBLIC;

ALTER TABLE medicuria_operations.m19_refunds ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m19_refunds.single_person_allowed IS 'M19 refund_needs_second_person was 0 at the decision';
CREATE TRIGGER z_m19_money_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m19_refunds
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_money_person_rule('refund_needs_second_person','decided_by');
ALTER TABLE medicuria_operations.m19_refunds
 DROP CONSTRAINT m19_refund_independent,ADD CONSTRAINT m19_refund_independent CHECK(decided_by IS NULL OR decided_by<>requested_by OR single_person_allowed);

ALTER TABLE medicuria_operations.m19_deposit_refunds ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m19_deposit_refunds.single_person_allowed IS 'M19 refund_needs_second_person was 0 at the decision';
CREATE TRIGGER z_m19_money_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m19_deposit_refunds
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_money_person_rule('refund_needs_second_person','decided_by');
ALTER TABLE medicuria_operations.m19_deposit_refunds
 DROP CONSTRAINT m19_deposit_refund_independent,ADD CONSTRAINT m19_deposit_refund_independent CHECK(decided_by IS NULL OR decided_by<>requested_by OR single_person_allowed);

ALTER TABLE medicuria_operations.m19_cancellation_requests ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m19_cancellation_requests.single_person_allowed IS 'M19 invoice_cancellation_needs_second_person was 0 at the decision';
CREATE TRIGGER z_m19_money_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m19_cancellation_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_money_person_rule('invoice_cancellation_needs_second_person','decided_by');
ALTER TABLE medicuria_operations.m19_cancellation_requests
 DROP CONSTRAINT m19_cancellation_decider,ADD CONSTRAINT m19_cancellation_decider CHECK(decided_by IS NULL OR decided_by<>requested_by OR single_person_allowed);

ALTER TABLE medicuria_operations.m19_coverages ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m19_coverages.single_person_allowed IS 'M19 credit_exemption_needs_second_person was 0 at the decision';
CREATE TRIGGER z_m19_money_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m19_coverages
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_money_person_rule('credit_exemption_needs_second_person','decided_by');
ALTER TABLE medicuria_operations.m19_coverages
 DROP CONSTRAINT m19_coverage_independent,ADD CONSTRAINT m19_coverage_independent CHECK(decided_by IS NULL OR decided_by<>requested_by OR single_person_allowed);

ALTER TABLE medicuria_operations.m19_disputes ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m19_disputes.single_person_allowed IS 'M19 dispute_needs_second_person was 0 at the decision';
CREATE TRIGGER z_m19_money_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m19_disputes
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_money_person_rule('dispute_needs_second_person','resolved_by');
ALTER TABLE medicuria_operations.m19_disputes
 DROP CONSTRAINT m19_dispute_independent,ADD CONSTRAINT m19_dispute_independent CHECK(status IN('OPEN','WITHDRAWN') OR (resolved_by IS NOT NULL AND (resolved_by<>raised_by OR single_person_allowed) AND resolution_ref IS NOT NULL));

ALTER TABLE medicuria_operations.m19_expenses ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m19_expenses.single_person_allowed IS 'M19 supplier_bill_needs_second_person was 0 at the decision';
CREATE TRIGGER z_m19_money_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m19_expenses
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_money_person_rule('supplier_bill_needs_second_person','approved_by','refused_by');
ALTER TABLE medicuria_operations.m19_expenses
 DROP CONSTRAINT m19_expense_mc,ADD CONSTRAINT m19_expense_mc CHECK(approved_by IS NULL OR approved_by<>created_by OR single_person_allowed),
 DROP CONSTRAINT m19_expense_refused_by_another,ADD CONSTRAINT m19_expense_refused_by_another CHECK(refused_by IS NULL OR refused_by<>created_by OR single_person_allowed);

-- The check of a transfer and the first signature are rows of their own that are only ever added: their guards compare the two people and stamp the rule.
ALTER TABLE medicuria_operations.m19_payment_verifications ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m19_payment_verifications.single_person_allowed IS 'M19 transfer_check_needs_second_person was 0 at the step';
CREATE OR REPLACE FUNCTION medicuria_operations.m19_verification_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE p medicuria_operations.m19_payments%ROWTYPE;
BEGIN
 NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M19','transfer_check_needs_second_person',1)=0;
 SELECT * INTO p FROM medicuria_operations.m19_payments WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND payment_id=NEW.payment_id;
 IF p.status IS DISTINCT FROM 'CONFIRMED' OR (p.created_by=NEW.verified_by AND NOT NEW.single_person_allowed) THEN
  RAISE EXCEPTION 'm19_verification_not_allowed' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
ALTER TABLE medicuria_operations.m19_deposit_verifications ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m19_deposit_verifications.single_person_allowed IS 'M19 transfer_check_needs_second_person was 0 at the step';
CREATE OR REPLACE FUNCTION medicuria_operations.m19_deposit_verification_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE d medicuria_operations.m19_folio_deposits%ROWTYPE;
BEGIN
 NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M19','transfer_check_needs_second_person',1)=0;
 SELECT * INTO d FROM medicuria_operations.m19_folio_deposits WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND deposit_id=NEW.deposit_id;
 -- Whoever received the deposit checks it only when the hospital lets one person do both.
 IF NOT FOUND OR (d.received_by=NEW.verified_by AND NOT NEW.single_person_allowed) OR EXISTS(SELECT 1 FROM medicuria_operations.m19_tender_types t
   WHERE t.cell_id=d.cell_id AND t.facility_id=d.facility_id AND t.code=d.tender_code AND (t.kind='CASH' OR t.requires_gateway)) THEN
  RAISE EXCEPTION 'm19_verification_not_allowed' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
ALTER TABLE medicuria_operations.m19_expense_signatures ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m19_expense_signatures.single_person_allowed IS 'M19 supplier_bill_needs_second_person was 0 at the step';
CREATE OR REPLACE FUNCTION medicuria_operations.m19_expense_signature_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'm19_expense_signature_immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
 NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M19','supplier_bill_needs_second_person',1)=0;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_expenses e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.expense_id=NEW.expense_id
    AND e.status='DRAFT' AND (e.created_by<>NEW.signer OR NEW.single_person_allowed) AND e.net_minor+e.tax_minor=NEW.amount_minor) THEN
  RAISE EXCEPTION 'm19_expense_signature_refused' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
COMMIT;
