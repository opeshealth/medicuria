-- Undo of V1900. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops when a counter sale was billed: without the kind of the account its customer would be read as a patient who owes money. A hospital in
-- that case keeps V1900; the earlier service runs with it in place and shows the sale like any other bill.
-- The migrator's list (medicuria_migrator.applied) still names V1900 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
LOCK TABLE medicuria_operations.m19_accounts, medicuria_operations.m19_invoices, medicuria_operations.m19_charges, medicuria_operations.m19_credit_notes, medicuria_operations.m19_payer_allocations,
 medicuria_operations.m19_coverages, medicuria_operations.m19_folio_deposits IN ACCESS EXCLUSIVE MODE;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.m19_accounts WHERE account_kind='COUNTER_SALE') THEN RAISE EXCEPTION 'counter sales are recorded: keep V1900'; END IF;
END $u$;
-- The check as V1330 left it.
CREATE OR REPLACE FUNCTION medicuria_operations.m19_second_person_check() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE k text; setting text; subject uuid; amount bigint; service constant uuid:='00000000-0000-0000-0000-00000000019c'; ok boolean;
BEGIN
 IF TG_TABLE_NAME='m19_invoices' THEN
  IF NEW.cancelled_by=service OR medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M19','invoice_cancellation_needs_request',0)<>1 THEN RETURN NULL; END IF;
  IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_cancellation_requests q WHERE q.cell_id=NEW.cell_id AND q.facility_id=NEW.facility_id
     AND q.invoice_id=NEW.invoice_id AND q.status='APPROVED') THEN
   RAISE EXCEPTION 'm19_needs_second_person' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NULL;
 ELSIF TG_TABLE_NAME='m19_charges' THEN
  IF NEW.reversed_by=service THEN RETURN NULL; END IF;
  k:='CHARGE_REVERSAL';setting:='charge_reversal_needs_second_person';subject:=NEW.charge_id;
 ELSIF TG_TABLE_NAME='m19_credit_notes' THEN
  -- Issued by the billing service itself for a refund that another person already approved.
  IF NEW.credited_by=service THEN RETURN NULL; END IF;
  k:='CREDIT_NOTE';setting:='credit_note_needs_second_person';subject:=NEW.invoice_id;amount:=NEW.amount_minor;
 ELSIF TG_TABLE_NAME='m19_treasury_transfers' THEN
  k:='TREASURY_TRANSFER';setting:='money_transfer_needs_second_person';amount:=NEW.amount_minor;
 ELSE
  -- An allocation made from the invoice screen carries this key; the insurance service sends its own.
  IF NEW.business_key NOT LIKE 'INVOICE-ALLOC|%' THEN RETURN NULL; END IF;
  k:='PAYER_SHARE';setting:='payer_share_needs_second_person';subject:=NEW.invoice_id;amount:=NEW.amount_minor;
 END IF;
 IF medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M19',setting,0)<>1 THEN RETURN NULL; END IF;
 SELECT EXISTS(SELECT 1 FROM medicuria_operations.m19_correction_requests q WHERE q.cell_id=NEW.cell_id AND q.facility_id=NEW.facility_id AND q.kind=k
  AND q.status='APPROVED' AND q.decided_at>=transaction_timestamp() AND (subject IS NULL OR q.subject_id=subject) AND (amount IS NULL OR q.amount_minor=amount)) INTO ok;
 IF NOT ok THEN RAISE EXCEPTION 'm19_needs_second_person' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NULL;
END $f$;
DROP TRIGGER m19_counter_sale_cancel_stamp ON medicuria_operations.m19_invoices;
DROP FUNCTION medicuria_operations.m19_counter_sale_cancel_stamp();
ALTER TABLE medicuria_operations.m19_invoices DROP COLUMN sale_cancel_alone;
DROP TRIGGER m19_counter_sale_credit_rule ON medicuria_operations.m19_credit_notes;
DROP FUNCTION medicuria_operations.m19_counter_sale_credit_rule();
ALTER TABLE medicuria_operations.m19_credit_notes DROP COLUMN sale_cancel_alone;
DROP TRIGGER m19_counter_sale_charge_rule ON medicuria_operations.m19_charges;
DROP FUNCTION medicuria_operations.m19_counter_sale_charge_rule();
DROP TRIGGER m19_counter_sale_no_share ON medicuria_operations.m19_payer_allocations;
DROP TRIGGER m19_counter_sale_no_coverage ON medicuria_operations.m19_coverages;
DROP TRIGGER m19_counter_sale_no_deposit ON medicuria_operations.m19_folio_deposits;
DROP FUNCTION medicuria_operations.m19_counter_sale_has_no_patient_money();
DROP TRIGGER m19_account_kind_rule ON medicuria_operations.m19_accounts;
DROP FUNCTION medicuria_operations.m19_account_kind_rule();
DROP INDEX medicuria_operations.m19_account_one_per_sale;
ALTER TABLE medicuria_operations.m19_accounts
 DROP CONSTRAINT m19_account_kind_shape,
 DROP COLUMN sale_request_hash,DROP COLUMN customer_phone,DROP COLUMN customer_name,DROP COLUMN account_kind;
COMMIT;
