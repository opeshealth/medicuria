-- MEDICURIA V1900 (M19, additive): the bill of a pharmacy counter sale, sold to a customer who is not a patient.
-- 1. An account has a kind: PATIENT (every account until today) or COUNTER_SALE. The reference of a counter sale account is the id of the sale the
--    pharmacy gave it, never a patient; the name and the telephone are what the customer gave, and may be missing. Kind, customer and the
--    fingerprint of the request never change. One account per sale, for good, so a repeated request finds the same bill.
-- 2. The charges, the invoice, the payments, the refunds, the shifts and the journals are the ones every other bill uses. Nothing here moves money.
-- 3. What belongs to a patient is refused on a counter sale: an insurer's share, credit or an exemption, a deposit, a visit or an admission.
-- 4. Three hospital settings of M19 are checked here as well as in the service: counter_sales_accepted (ships 1) when the account is made, and
--    counter_sale_discounts_allowed (ships 0) for a discount or a credit note. With discounts off, a credit note takes off a counter sale only what was given
--    back or never arrived, or the whole rest of an unpaid bill by the service itself (the cancellation of the sale). Who may cancel
--    (counter_sale_cancel_by) is told from the verified rights in the service: the database does not know a job.
-- 5. counter_sale_cancel_second_person (ships 0): one person cancels an unpaid counter sale; with 1 it takes a cancellation request (V516) that another
--    person approves. The rule in force is stamped on the cancelled bill, or on the credit note that closes it, always from the setting and never from
--    what the writer sent, and the check reads the stamp. The requests other invoices, reversals and credit notes may need are not touched.
-- Needs V121, V168, V440, V500, V517 and V1326 (hospital_setting). Undo: U1900.
BEGIN;
SET LOCAL lock_timeout='10s';

-- 1. The kind of an account -----------------------------------------------------------------------------------------------------------------
ALTER TABLE medicuria_operations.m19_accounts
 ADD COLUMN account_kind varchar(12) NOT NULL DEFAULT 'PATIENT' CHECK(account_kind IN('PATIENT','COUNTER_SALE')),
 ADD COLUMN customer_name varchar(200) CHECK(length(btrim(customer_name))>0),
 ADD COLUMN customer_phone varchar(40) CHECK(length(btrim(customer_phone))>0),
 ADD COLUMN sale_request_hash char(64),
 ADD CONSTRAINT m19_account_kind_shape CHECK(CASE WHEN account_kind='COUNTER_SALE' THEN encounter_ref IS NULL AND visit_ref IS NULL AND sale_request_hash IS NOT NULL
  ELSE customer_name IS NULL AND customer_phone IS NULL AND sale_request_hash IS NULL END);
COMMENT ON COLUMN medicuria_operations.m19_accounts.account_kind IS 'COUNTER_SALE: patient_ref is the id of a pharmacy counter sale, not a patient';
CREATE UNIQUE INDEX m19_account_one_per_sale ON medicuria_operations.m19_accounts(cell_id,facility_id,patient_ref) WHERE account_kind='COUNTER_SALE';

CREATE FUNCTION medicuria_operations.m19_account_kind_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF (NEW.account_kind,NEW.customer_name,NEW.customer_phone,NEW.sale_request_hash) IS DISTINCT FROM (OLD.account_kind,OLD.customer_name,OLD.customer_phone,OLD.sale_request_hash)
     OR (OLD.account_kind='COUNTER_SALE' AND NEW.patient_ref<>OLD.patient_ref) THEN
   RAISE EXCEPTION 'm19_account_kind_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
  IF NEW.account_kind='COUNTER_SALE' AND (NEW.visit_ref IS NOT NULL OR NEW.encounter_ref IS NOT NULL) THEN
   RAISE EXCEPTION 'm19_counter_sale_not_a_patient' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.account_kind='COUNTER_SALE' THEN
  IF medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M19','counter_sales_accepted',1)=0 THEN
   RAISE EXCEPTION 'm19_counter_sales_off' USING ERRCODE='integrity_constraint_violation'; END IF;
  -- The reference of a sale is its own: one that already names a patient is never used for a customer.
  IF EXISTS(SELECT 1 FROM medicuria_operations.m19_patient_labels l WHERE l.cell_id=NEW.cell_id AND l.facility_id=NEW.facility_id AND l.patient_ref=NEW.patient_ref)
     OR EXISTS(SELECT 1 FROM medicuria_operations.m19_accounts a WHERE a.cell_id=NEW.cell_id AND a.facility_id=NEW.facility_id AND a.patient_ref=NEW.patient_ref AND a.status='OPEN') THEN
   RAISE EXCEPTION 'm19_counter_sale_id_in_use' USING ERRCODE='integrity_constraint_violation'; END IF;
 ELSIF EXISTS(SELECT 1 FROM medicuria_operations.m19_accounts a WHERE a.cell_id=NEW.cell_id AND a.facility_id=NEW.facility_id AND a.patient_ref=NEW.patient_ref AND a.account_kind='COUNTER_SALE') THEN
  RAISE EXCEPTION 'm19_counter_sale_not_a_patient' USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m19_account_kind_rule() FROM PUBLIC;
CREATE TRIGGER m19_account_kind_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m19_accounts
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_account_kind_rule();

-- 2. What belongs to a patient --------------------------------------------------------------------------------------------------------------
CREATE FUNCTION medicuria_operations.m19_counter_sale_has_no_patient_money() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE account uuid;
BEGIN
 IF TG_TABLE_NAME='m19_payer_allocations' THEN
  SELECT i.account_id INTO account FROM medicuria_operations.m19_invoices i WHERE i.cell_id=NEW.cell_id AND i.facility_id=NEW.facility_id AND i.invoice_id=NEW.invoice_id;
 ELSE
  account:=(to_jsonb(NEW)->>'account_id')::uuid;
 END IF;
 IF EXISTS(SELECT 1 FROM medicuria_operations.m19_accounts a WHERE a.cell_id=NEW.cell_id AND a.facility_id=NEW.facility_id AND a.account_id=account AND a.account_kind='COUNTER_SALE') THEN
  RAISE EXCEPTION 'm19_counter_sale_not_a_patient' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m19_counter_sale_has_no_patient_money() FROM PUBLIC;
CREATE TRIGGER m19_counter_sale_no_share BEFORE INSERT ON medicuria_operations.m19_payer_allocations
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_counter_sale_has_no_patient_money();
CREATE TRIGGER m19_counter_sale_no_coverage BEFORE INSERT ON medicuria_operations.m19_coverages
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_counter_sale_has_no_patient_money();
CREATE TRIGGER m19_counter_sale_no_deposit BEFORE INSERT ON medicuria_operations.m19_folio_deposits
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_counter_sale_has_no_patient_money();

-- 3. The lines of a sale are the ones the pharmacy sent, priced by the service; a discount only where the hospital allows it -------------------------
CREATE FUNCTION medicuria_operations.m19_counter_sale_charge_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE sale boolean;
BEGIN
 IF TG_OP='INSERT' THEN
  SELECT a.account_kind='COUNTER_SALE' INTO sale FROM medicuria_operations.m19_accounts a WHERE a.cell_id=NEW.cell_id AND a.facility_id=NEW.facility_id AND a.account_id=NEW.account_id;
  -- 00000000-0000-0000-0000-00000000019c: the service principal that prices services (ChargeCaptureService.CAPTURE_PRINCIPAL). No person adds a line.
  IF COALESCE(sale,false)<>(NEW.source_kind='COUNTER_SALE') OR (COALESCE(sale,false) AND NEW.created_by<>'00000000-0000-0000-0000-00000000019c'::uuid) THEN
   RAISE EXCEPTION 'm19_counter_sale_lines_fixed' USING ERRCODE='integrity_constraint_violation'; END IF;
 END IF;
 IF NEW.source_kind='COUNTER_SALE' AND (NEW.discount_minor>0 OR NEW.discount_request_status IS NOT NULL)
    AND medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M19','counter_sale_discounts_allowed',0)=0 THEN
  RAISE EXCEPTION 'm19_counter_sale_discount_off' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m19_counter_sale_charge_rule() FROM PUBLIC;
CREATE TRIGGER m19_counter_sale_charge_rule BEFORE INSERT OR UPDATE OF discount_minor,discount_request_status ON medicuria_operations.m19_charges
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_counter_sale_charge_rule();

ALTER TABLE medicuria_operations.m19_credit_notes ADD COLUMN sale_cancel_alone boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m19_credit_notes.sale_cancel_alone IS 'Counter sale: money given back is taken off, or M19 counter_sale_cancel_second_person was 0 when the rest was taken off';
CREATE FUNCTION medicuria_operations.m19_counter_sale_credit_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE service constant uuid:='00000000-0000-0000-0000-00000000019c';covered boolean;credited bigint;corrected bigint;back bigint;bill medicuria_operations.m19_invoices%ROWTYPE;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_accounts a WHERE a.cell_id=NEW.cell_id AND a.facility_id=NEW.facility_id AND a.account_id=NEW.account_id AND a.account_kind='COUNTER_SALE')
    THEN NEW.sale_cancel_alone:=false; RETURN NEW; END IF;
 SELECT * INTO bill FROM medicuria_operations.m19_invoices i WHERE i.cell_id=NEW.cell_id AND i.facility_id=NEW.facility_id AND i.invoice_id=NEW.invoice_id;
 -- corrected: what the service already took off for money given back. A discount given while discounts were on does not count against it.
 SELECT COALESCE(sum(n.amount_minor),0),COALESCE(sum(n.amount_minor) FILTER(WHERE n.credited_by=service),0) INTO credited,corrected FROM medicuria_operations.m19_credit_notes n WHERE n.cell_id=NEW.cell_id AND n.facility_id=NEW.facility_id AND n.invoice_id=NEW.invoice_id;
 SELECT COALESCE(sum(r.amount_minor),0) INTO back FROM medicuria_operations.m19_refunds r WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.invoice_id=NEW.invoice_id AND r.status='SETTLED';
 covered:=(CASE WHEN NEW.credited_by=service THEN corrected ELSE credited END)+NEW.amount_minor<=back;
 NEW.sale_cancel_alone:=covered OR medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M19','counter_sale_cancel_second_person',0)=0;
 IF covered OR medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M19','counter_sale_discounts_allowed',0)<>0 THEN RETURN NEW; END IF;
 IF NEW.credited_by=service AND bill.paid_minor=0 AND credited+NEW.amount_minor=bill.total_minor THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_counter_sale_discount_off' USING ERRCODE='integrity_constraint_violation';
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m19_counter_sale_credit_rule() FROM PUBLIC;
CREATE TRIGGER m19_counter_sale_credit_rule BEFORE INSERT ON medicuria_operations.m19_credit_notes
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_counter_sale_credit_rule();

-- 4. One person or two for the cancellation of an unpaid counter sale ------------------------------------------------------------------------------
ALTER TABLE medicuria_operations.m19_invoices ADD COLUMN sale_cancel_alone boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m19_invoices.sale_cancel_alone IS 'M19 counter_sale_cancel_second_person was 0 when this unpaid counter sale was cancelled';
CREATE FUNCTION medicuria_operations.m19_counter_sale_cancel_stamp() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.sale_cancel_alone:=false; RETURN NEW; END IF;
 NEW.sale_cancel_alone:=OLD.sale_cancel_alone;
 IF NEW.status='CANCELLED' AND OLD.status<>'CANCELLED' THEN
  NEW.sale_cancel_alone:=NEW.paid_minor=0
   AND EXISTS(SELECT 1 FROM medicuria_operations.m19_accounts a WHERE a.cell_id=NEW.cell_id AND a.facility_id=NEW.facility_id AND a.account_id=NEW.account_id AND a.account_kind='COUNTER_SALE')
   AND medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M19','counter_sale_cancel_second_person',0)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m19_counter_sale_cancel_stamp() FROM PUBLIC;
CREATE TRIGGER m19_counter_sale_cancel_stamp BEFORE INSERT OR UPDATE ON medicuria_operations.m19_invoices
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_counter_sale_cancel_stamp();

-- The check of V1326 and V1330 with one branch in front for counter sales; every other line is unchanged. The charges of a sale go with its cancelled bill.
CREATE OR REPLACE FUNCTION medicuria_operations.m19_second_person_check() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE k text; setting text; subject uuid; amount bigint; service constant uuid:='00000000-0000-0000-0000-00000000019c'; ok boolean; alone boolean; bill_id uuid;
BEGIN
 IF TG_TABLE_NAME IN('m19_invoices','m19_charges','m19_credit_notes') THEN
  IF EXISTS(SELECT 1 FROM medicuria_operations.m19_accounts a WHERE a.cell_id=NEW.cell_id AND a.facility_id=NEW.facility_id AND a.account_id=NEW.account_id AND a.account_kind='COUNTER_SALE') THEN
   IF TG_TABLE_NAME='m19_credit_notes' THEN
    -- Only the credit note by which the service closes a sale; one a person gives keeps the check below.
    IF NEW.credited_by=service THEN alone:=NEW.sale_cancel_alone; bill_id:=NEW.invoice_id; END IF;
   ELSE
    SELECT i.invoice_id,i.sale_cancel_alone INTO bill_id,alone FROM medicuria_operations.m19_invoices i WHERE i.cell_id=NEW.cell_id AND i.facility_id=NEW.facility_id
     AND i.account_id=NEW.account_id AND i.status='CANCELLED' AND i.paid_minor=0;
   END IF;
   IF bill_id IS NOT NULL THEN
    IF alone THEN RETURN NULL; END IF;
    IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_cancellation_requests q WHERE q.cell_id=NEW.cell_id AND q.facility_id=NEW.facility_id
       AND q.invoice_id=bill_id AND q.status='APPROVED' AND q.decided_by<>q.requested_by) THEN
     RAISE EXCEPTION 'm19_counter_sale_cancel_needs_second_person' USING ERRCODE='integrity_constraint_violation'; END IF;
    RETURN NULL;
   END IF;
  END IF;
 END IF;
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
