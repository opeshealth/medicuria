-- MEDICURIA U1740 (operations-core) - takes V1740 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops when one person took both steps of a decision: the earlier checks would refuse such a row. Afterwards another person decides in every case
-- again. Lost: the stamps; the rows, their amounts and the audit records stay. Values stored for the settings stay in facility_settings, unused.
-- The migrator's list (medicuria_migrator.applied) still names V1740 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
LOCK TABLE medicuria_operations.m19_refunds,
 medicuria_operations.m19_deposit_refunds,
 medicuria_operations.m19_cancellation_requests,
 medicuria_operations.m19_coverages,
 medicuria_operations.m19_disputes,
 medicuria_operations.m19_expenses,
 medicuria_operations.m19_payment_verifications,
 medicuria_operations.m19_deposit_verifications,
 medicuria_operations.m19_expense_signatures IN ACCESS EXCLUSIVE MODE;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.m19_refunds WHERE decided_by=requested_by)
  OR EXISTS(SELECT 1 FROM medicuria_operations.m19_deposit_refunds WHERE decided_by=requested_by)
  OR EXISTS(SELECT 1 FROM medicuria_operations.m19_cancellation_requests WHERE decided_by=requested_by)
  OR EXISTS(SELECT 1 FROM medicuria_operations.m19_coverages WHERE decided_by=requested_by)
  OR EXISTS(SELECT 1 FROM medicuria_operations.m19_disputes WHERE resolved_by=raised_by)
  OR EXISTS(SELECT 1 FROM medicuria_operations.m19_expenses WHERE approved_by=created_by)
  OR EXISTS(SELECT 1 FROM medicuria_operations.m19_expenses WHERE refused_by=created_by)
  OR EXISTS(SELECT 1 FROM medicuria_operations.m19_payment_verifications x JOIN medicuria_operations.m19_payments p USING(cell_id,facility_id,payment_id) WHERE x.verified_by=p.created_by)
  OR EXISTS(SELECT 1 FROM medicuria_operations.m19_deposit_verifications x JOIN medicuria_operations.m19_folio_deposits p USING(cell_id,facility_id,deposit_id) WHERE x.verified_by=p.received_by)
  OR EXISTS(SELECT 1 FROM medicuria_operations.m19_expense_signatures x JOIN medicuria_operations.m19_expenses p USING(cell_id,facility_id,expense_id) WHERE x.signer=p.created_by) THEN
  RAISE EXCEPTION 'one person took both steps: keep V1740'; END IF;
END $u$;
DROP TRIGGER z_m19_money_person_rule ON medicuria_operations.m19_refunds;
ALTER TABLE medicuria_operations.m19_refunds
 DROP CONSTRAINT m19_refund_independent,ADD CONSTRAINT m19_refund_independent CHECK(decided_by IS NULL OR decided_by<>requested_by),
 DROP COLUMN single_person_allowed;
DROP TRIGGER z_m19_money_person_rule ON medicuria_operations.m19_deposit_refunds;
ALTER TABLE medicuria_operations.m19_deposit_refunds
 DROP CONSTRAINT m19_deposit_refund_independent,ADD CONSTRAINT m19_deposit_refund_independent CHECK(decided_by IS NULL OR decided_by<>requested_by),
 DROP COLUMN single_person_allowed;
DROP TRIGGER z_m19_money_person_rule ON medicuria_operations.m19_cancellation_requests;
ALTER TABLE medicuria_operations.m19_cancellation_requests
 DROP CONSTRAINT m19_cancellation_decider,ADD CONSTRAINT m19_cancellation_decider CHECK(decided_by IS NULL OR decided_by<>requested_by),
 DROP COLUMN single_person_allowed;
DROP TRIGGER z_m19_money_person_rule ON medicuria_operations.m19_coverages;
ALTER TABLE medicuria_operations.m19_coverages
 DROP CONSTRAINT m19_coverage_independent,ADD CONSTRAINT m19_coverage_independent CHECK(decided_by IS NULL OR decided_by<>requested_by),
 DROP COLUMN single_person_allowed;
DROP TRIGGER z_m19_money_person_rule ON medicuria_operations.m19_disputes;
ALTER TABLE medicuria_operations.m19_disputes
 DROP CONSTRAINT m19_dispute_independent,ADD CONSTRAINT m19_dispute_independent CHECK(status IN('OPEN','WITHDRAWN') OR (resolved_by IS NOT NULL AND resolved_by<>raised_by AND resolution_ref IS NOT NULL)),
 DROP COLUMN single_person_allowed;
DROP TRIGGER z_m19_money_person_rule ON medicuria_operations.m19_expenses;
ALTER TABLE medicuria_operations.m19_expenses
 DROP CONSTRAINT m19_expense_mc,ADD CONSTRAINT m19_expense_mc CHECK(approved_by IS NULL OR approved_by<>created_by),
 DROP CONSTRAINT m19_expense_refused_by_another,ADD CONSTRAINT m19_expense_refused_by_another CHECK(refused_by IS NULL OR refused_by<>created_by),
 DROP COLUMN single_person_allowed;
CREATE OR REPLACE FUNCTION medicuria_operations.m19_verification_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE p medicuria_operations.m19_payments%ROWTYPE;
BEGIN
 SELECT * INTO p FROM medicuria_operations.m19_payments WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND payment_id=NEW.payment_id;
 IF p.status IS DISTINCT FROM 'CONFIRMED' OR p.created_by=NEW.verified_by THEN
  RAISE EXCEPTION 'm19_verification_not_allowed' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
ALTER TABLE medicuria_operations.m19_payment_verifications DROP COLUMN single_person_allowed;
CREATE OR REPLACE FUNCTION medicuria_operations.m19_deposit_verification_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE d medicuria_operations.m19_folio_deposits%ROWTYPE;
BEGIN
 SELECT * INTO d FROM medicuria_operations.m19_folio_deposits WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND deposit_id=NEW.deposit_id;
 -- Whoever received the deposit never checks it. This is not a setting.
 IF NOT FOUND OR d.received_by=NEW.verified_by OR EXISTS(SELECT 1 FROM medicuria_operations.m19_tender_types t
   WHERE t.cell_id=d.cell_id AND t.facility_id=d.facility_id AND t.code=d.tender_code AND (t.kind='CASH' OR t.requires_gateway)) THEN
  RAISE EXCEPTION 'm19_verification_not_allowed' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
ALTER TABLE medicuria_operations.m19_deposit_verifications DROP COLUMN single_person_allowed;
CREATE OR REPLACE FUNCTION medicuria_operations.m19_expense_signature_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'm19_expense_signature_immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_expenses e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.expense_id=NEW.expense_id
    AND e.status='DRAFT' AND e.created_by<>NEW.signer AND e.net_minor+e.tax_minor=NEW.amount_minor) THEN
  RAISE EXCEPTION 'm19_expense_signature_refused' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
ALTER TABLE medicuria_operations.m19_expense_signatures DROP COLUMN single_person_allowed;
DROP FUNCTION medicuria_operations.m19_money_person_rule();
COMMIT;
