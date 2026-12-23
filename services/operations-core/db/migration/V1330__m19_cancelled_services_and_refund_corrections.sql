-- M19 V1330: services cancelled after they were captured, more services charged automatically, and refunds that correct the bill.
-- 1. Births, blood transfusions, ambulance trips and mortuary admissions become billable services. Nothing is charged until the hospital prices them.
-- 2. A captured service that its department cancels is VOID when it was never charged; otherwise its charge is taken back, or, once a bill with money on
--    it was issued, the item says TO_CORRECT and stays on the cashier's list until the bill is corrected.
-- 3. A charge that is only calculated can be taken back. It never reached the ledger, so it has no posting date and no journal.
-- 4. A refund may also correct the bill (with_credit_note), and a transfer that never reached the hospital is taken off the bill (NOT_RECEIVED).
--    The rule that nobody approves money out for themselves is unchanged.
-- Rows stored before this migration are not changed.
BEGIN;
ALTER TABLE medicuria_operations.m19_service_tariffs DROP CONSTRAINT m19_service_tariffs_source_kind_check;
ALTER TABLE medicuria_operations.m19_service_tariffs ADD CONSTRAINT m19_service_tariffs_source_kind_check
 CHECK(source_kind IN('REGISTRATION','CONSULTATION','LAB_TEST','IMAGING','DISPENSE','BED','TRIAGE_ARRIVAL','BED_DAY','EMAR_DOSE','WARD_ROUND','PROCEDURE','BIRTH','TRANSFUSION','AMBULANCE','MORTUARY'));
ALTER TABLE medicuria_operations.m19_billable_items DROP CONSTRAINT m19_billable_items_source_kind_check;
ALTER TABLE medicuria_operations.m19_billable_items ADD CONSTRAINT m19_billable_items_source_kind_check
 CHECK(source_kind IN('REGISTRATION','CONSULTATION','LAB_TEST','IMAGING','DISPENSE','BED','TRIAGE_ARRIVAL','BED_DAY','EMAR_DOSE','WARD_ROUND','PROCEDURE','BIRTH','TRANSFUSION','AMBULANCE','MORTUARY'));

ALTER TABLE medicuria_operations.m19_billable_items DROP CONSTRAINT m19_billable_items_status_check;
ALTER TABLE medicuria_operations.m19_billable_items
 ADD CONSTRAINT m19_billable_items_status_check CHECK(status IN('UNPRICED','CHARGED','VOID')),
 ADD COLUMN service_cancelled_at timestamptz,
 ADD COLUMN cancel_outcome varchar(12) CHECK(cancel_outcome IN('REMOVED','TO_CORRECT')),
 ADD CONSTRAINT m19_bi_cancel_shape CHECK((service_cancelled_at IS NULL)=(cancel_outcome IS NULL) AND (status<>'VOID' OR cancel_outcome IS NOT DISTINCT FROM 'REMOVED') AND (cancel_outcome IS DISTINCT FROM 'TO_CORRECT' OR status='CHARGED'));
CREATE INDEX m19_bi_to_correct ON medicuria_operations.m19_billable_items(cell_id,facility_id,service_cancelled_at) WHERE cancel_outcome='TO_CORRECT';

ALTER TABLE medicuria_operations.m19_charges DROP CONSTRAINT m19_charge_posted_shape;
ALTER TABLE medicuria_operations.m19_charges ADD CONSTRAINT m19_charge_posted_shape
 CHECK((posted_at IS NULL)=(posted_by IS NULL) AND (status NOT IN('POSTED','INVOICED') OR posted_at IS NOT NULL) AND (status<>'CALCULATED' OR posted_at IS NULL));
CREATE OR REPLACE FUNCTION medicuria_operations.m19_charge_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE strip text[]:=ARRAY['status','version','invoice_id','posted_by','posted_at','reversed_by','reversed_at','reverse_reason'];
 disc text[]:=ARRAY['discount_minor','discount_basis_ref','discount_approved_by','net_minor','tax_minor'];
 req text[]:=ARRAY['discount_request_status','discount_requested_minor','discount_request_basis','discount_requested_by','discount_requested_at',
  'discount_decided_by','discount_decided_at','discount_decision_note'];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_charge_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'm19_charge_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='CALCULATED' AND NEW.status='CALCULATED' THEN
  IF (to_jsonb(NEW)-strip-disc-req) IS DISTINCT FROM (to_jsonb(OLD)-strip-disc-req) THEN
   RAISE EXCEPTION 'm19_charge_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
  -- request: only from no request (or a decided one) to PENDING, with the discount itself untouched
  IF NEW.discount_request_status='PENDING' AND OLD.discount_request_status IS DISTINCT FROM 'PENDING' THEN
   IF (to_jsonb(NEW)-strip-req) IS DISTINCT FROM (to_jsonb(OLD)-strip-req) OR NEW.discount_decided_by IS NOT NULL THEN
    RAISE EXCEPTION 'm19_charge_discount_request_invalid' USING ERRCODE='integrity_constraint_violation'; END IF;
   RETURN NEW;
  END IF;
  -- decision: PENDING to APPROVED (the requested amount and basis are applied unchanged) or REJECTED (the discount is untouched)
  IF OLD.discount_request_status='PENDING' AND NEW.discount_request_status IN('APPROVED','REJECTED') THEN
   IF NEW.discount_requested_minor IS DISTINCT FROM OLD.discount_requested_minor OR NEW.discount_request_basis IS DISTINCT FROM OLD.discount_request_basis
      OR NEW.discount_requested_by IS DISTINCT FROM OLD.discount_requested_by OR NEW.discount_requested_at IS DISTINCT FROM OLD.discount_requested_at THEN
    RAISE EXCEPTION 'm19_charge_discount_request_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
   IF NEW.discount_request_status='APPROVED' AND (NEW.discount_minor<>OLD.discount_requested_minor OR NEW.discount_basis_ref IS DISTINCT FROM OLD.discount_request_basis
      OR NEW.discount_approved_by IS DISTINCT FROM NEW.discount_decided_by) THEN
    RAISE EXCEPTION 'm19_charge_discount_not_as_requested' USING ERRCODE='integrity_constraint_violation'; END IF;
   IF NEW.discount_request_status='REJECTED' AND (to_jsonb(NEW)-strip-req) IS DISTINCT FROM (to_jsonb(OLD)-strip-req) THEN
    RAISE EXCEPTION 'm19_charge_discount_request_invalid' USING ERRCODE='integrity_constraint_violation'; END IF;
   RETURN NEW;
  END IF;
  -- nothing else may change a discount any more: no direct application without an approved request
  IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) THEN
   RAISE EXCEPTION 'm19_charge_discount_needs_request' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) THEN
  RAISE EXCEPTION 'm19_charge_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (OLD.status,NEW.status) IN(('CALCULATED','POSTED'),('POSTED','INVOICED'),('INVOICED','POSTED'),('POSTED','REVERSED'),('CALCULATED','REVERSED')) THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_charge_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;

ALTER TABLE medicuria_operations.m19_refunds
 ADD COLUMN with_credit_note boolean NOT NULL DEFAULT false,
 ADD COLUMN kind varchar(12) NOT NULL DEFAULT 'GIVEN_BACK' CHECK(kind IN('GIVEN_BACK','NOT_RECEIVED')),
 ADD CONSTRAINT m19_refund_not_received_shape CHECK(kind<>'NOT_RECEIVED' OR (shift_id IS NULL AND NOT with_credit_note));
ALTER TABLE medicuria_operations.m19_deposit_refunds
 ADD COLUMN kind varchar(12) NOT NULL DEFAULT 'GIVEN_BACK' CHECK(kind IN('GIVEN_BACK','NOT_RECEIVED')),
 ADD CONSTRAINT m19_deposit_refund_not_received_shape CHECK(kind<>'NOT_RECEIVED' OR shift_id IS NULL);

-- As V1326, with the credit note that a decided refund carries.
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
COMMIT;
