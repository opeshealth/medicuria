-- M19 V1326: the cash drawer, money moved between accounts, and corrections that a second person decides.
-- 1. A cashier may count and close the own shift while the hospital setting shift_close_second_person is 0 (it ships 0, so a hospital with one
--    cashier on duty can finish the day). The rule in force is stamped on the shift when it closes and the CHECK reads the stamp.
-- 2. A supplier bill paid in cash names the drawer the cash came out of, so the expected cash of the shift falls by the same amount.
-- 3. A treasury transfer moves money between the hospital's money accounts only; cash taken from a drawer comes from the mover's own open drawer.
-- 4. A credit note, a charge reversal, money moved between accounts and a payer's share typed by a person can each wait for a second person
--    (four settings, each ships 0, as drawn: the step acts at once). While a setting is 1, PostgreSQL accepts the step only together with a request
--    that another person approved in the same transaction. A direct cancellation obeys invoice_cancellation_needs_request in the same way.
-- Rows stored before this migration are not changed.
BEGIN;

-- A numeric hospital setting, or its installed value while the hospital has not changed it. Row-level security of facility_settings applies.
CREATE FUNCTION medicuria_operations.hospital_setting(p_cell uuid,p_facility uuid,p_module text,p_key text,p_default bigint) RETURNS bigint
LANGUAGE sql STABLE AS $f$
 SELECT COALESCE((SELECT CASE WHEN jsonb_typeof(s.value)='number' THEN (s.value #>> '{}')::numeric::bigint END FROM medicuria_operations.facility_settings s
  WHERE s.cell_id=p_cell AND s.facility_id=p_facility AND s.module_id=p_module AND s.setting_key=p_key),p_default)
$f$;
REVOKE ALL ON FUNCTION medicuria_operations.hospital_setting(uuid,uuid,text,text,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_operations.hospital_setting(uuid,uuid,text,text,bigint) TO medicuria_operations_runtime;

-- 1. Shifts ------------------------------------------------------------------------------------------------------------------------------
ALTER TABLE medicuria_operations.m19_shifts ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_operations.m19_shifts
 DROP CONSTRAINT m19_shift_independent_close,
 ADD CONSTRAINT m19_shift_independent_close CHECK(closed_by IS NULL OR closed_by<>cashier_id OR single_person_allowed);
CREATE OR REPLACE FUNCTION medicuria_operations.m19_shift_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE strip text[]:=ARRAY['status','version','counted_cash_minor','expected_cash_minor','variance_minor','variance_reason','closed_by','closed_at','submitted_by','submitted_at','single_person_allowed'];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_shift_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) OR NEW.version<>OLD.version+1 THEN
  RAISE EXCEPTION 'm19_shift_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.submitted_at IS NOT NULL AND (NEW.submitted_at IS DISTINCT FROM OLD.submitted_at OR NEW.submitted_by IS DISTINCT FROM OLD.submitted_by) THEN
  RAISE EXCEPTION 'm19_shift_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 -- The rule stored on the shift is always the hospital's own setting at the moment of closing, never what the writer sent.
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.status='OPEN' AND NEW.status='SUBMITTED' AND NEW.closed_at IS NULL AND NEW.counted_cash_minor IS NULL THEN RETURN NEW; END IF;
 IF OLD.status IN('OPEN','SUBMITTED') AND NEW.status='CLOSED' THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M19','shift_close_second_person',0)=0;
  RETURN NEW;
 END IF;
 RAISE EXCEPTION 'm19_shift_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;

-- 2. Supplier bills paid in cash ---------------------------------------------------------------------------------------------------------
ALTER TABLE medicuria_operations.m19_expenses
 ADD COLUMN shift_id uuid,
 ADD CONSTRAINT m19_expense_shift FOREIGN KEY(cell_id,facility_id,shift_id) REFERENCES medicuria_operations.m19_shifts(cell_id,facility_id,shift_id),
 ADD CONSTRAINT m19_expense_shift_when_paid CHECK(shift_id IS NULL OR status='PAID');
CREATE INDEX m19_expenses_shift ON medicuria_operations.m19_expenses(cell_id,facility_id,shift_id) WHERE shift_id IS NOT NULL;
CREATE OR REPLACE FUNCTION medicuria_operations.m19_expense_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE fixed text[]:=ARRAY['status','version','approved_by','approved_at','paid_by','paid_at','paid_tender_code','payment_ref','journal_id','accrual_journal_id','accrued_by','accrued_at','shift_id'];
 cash boolean;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_expense_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (to_jsonb(NEW)-fixed)<>(to_jsonb(OLD)-fixed) THEN RAISE EXCEPTION 'm19_expense_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'm19_expense_invalid_transition' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='DRAFT' AND NEW.status='APPROVED' AND NEW.paid_by IS NULL AND NEW.paid_at IS NULL AND NEW.journal_id IS NULL THEN RETURN NEW; END IF;
 IF OLD.status='APPROVED' AND NEW.status='PAID' AND NEW.approved_by=OLD.approved_by AND NEW.approved_at=OLD.approved_at
    AND NEW.accrual_journal_id IS NOT DISTINCT FROM OLD.accrual_journal_id AND NEW.accrued_by IS NOT DISTINCT FROM OLD.accrued_by
    AND NEW.accrued_at IS NOT DISTINCT FROM OLD.accrued_at THEN
  SELECT t.kind='CASH' INTO cash FROM medicuria_operations.m19_tender_types t
   WHERE t.cell_id=NEW.cell_id AND t.facility_id=NEW.facility_id AND t.code=NEW.paid_tender_code;
  IF COALESCE(cash,false)<>(NEW.shift_id IS NOT NULL) THEN RAISE EXCEPTION 'm19_expense_cash_names_drawer' USING ERRCODE='integrity_constraint_violation'; END IF;
  IF NEW.shift_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_shifts s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id
     AND s.shift_id=NEW.shift_id AND s.status='OPEN' AND s.cashier_id=NEW.paid_by AND s.currency=NEW.currency) THEN
   RAISE EXCEPTION 'm19_expense_drawer_not_open' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 RAISE EXCEPTION 'm19_expense_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;

-- 3. Money moved between accounts ---------------------------------------------------------------------------------------------------------
-- A money account: an active asset account of class 5 (treasury), or the account of one of the hospital's ways of paying.
CREATE FUNCTION medicuria_operations.m19_treasury_transfer_check() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE n integer;
BEGIN
 SELECT count(*) INTO n FROM medicuria_operations.m19_ledger_accounts x
  WHERE x.cell_id=NEW.cell_id AND x.facility_id=NEW.facility_id AND x.code IN(NEW.from_account_code,NEW.to_account_code) AND x.status='ACTIVE' AND x.account_type='ASSET'
   AND (x.code LIKE '5%' OR EXISTS(SELECT 1 FROM medicuria_operations.m19_tender_types t WHERE t.cell_id=x.cell_id AND t.facility_id=x.facility_id AND t.ledger_account_code=x.code));
 IF n<>2 THEN RAISE EXCEPTION 'm19_transfer_money_accounts_only' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.shift_id IS NOT NULL THEN
  IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_shifts s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id AND s.shift_id=NEW.shift_id
     AND s.status='OPEN' AND s.cashier_id=NEW.moved_by AND s.currency=NEW.currency) THEN
   RAISE EXCEPTION 'm19_transfer_drawer_not_open' USING ERRCODE='integrity_constraint_violation'; END IF;
  IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_tender_types t WHERE t.cell_id=NEW.cell_id AND t.facility_id=NEW.facility_id
     AND t.kind='CASH' AND t.ledger_account_code=NEW.from_account_code) THEN
   RAISE EXCEPTION 'm19_transfer_drawer_holds_cash' USING ERRCODE='integrity_constraint_violation'; END IF;
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m19_treasury_transfer_check BEFORE INSERT ON medicuria_operations.m19_treasury_transfers
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_treasury_transfer_check();

-- 4. Corrections decided by a second person ------------------------------------------------------------------------------------------------
-- subject_id: the invoice (credit note, payer share), the charge (reversal) or the request itself (money moved). body: what will be carried out.
CREATE TABLE medicuria_operations.m19_correction_requests(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 request_id uuid NOT NULL,
 kind varchar(20) NOT NULL CHECK(kind IN('CREDIT_NOTE','CHARGE_REVERSAL','TREASURY_TRANSFER','PAYER_SHARE')),
 subject_id uuid NOT NULL,
 patient_ref uuid,
 amount_minor bigint NOT NULL CHECK(amount_minor>=0),
 currency char(3) NOT NULL,
 reason varchar(240) NOT NULL CHECK(length(btrim(reason))>0),
 body jsonb NOT NULL CHECK(jsonb_typeof(body)='object' AND octet_length(body::text)<=4096),
 status varchar(10) NOT NULL DEFAULT 'REQUESTED' CHECK(status IN('REQUESTED','APPROVED','REJECTED')),
 requested_by uuid NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid,
 decided_at timestamptz,
 decision_note varchar(240),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 PRIMARY KEY(cell_id,facility_id,request_id),
 CONSTRAINT m19_correction_decider CHECK(decided_by IS NULL OR decided_by<>requested_by),
 CONSTRAINT m19_correction_shape CHECK((status='REQUESTED')=(decided_by IS NULL) AND (decided_by IS NULL)=(decided_at IS NULL)),
 CONSTRAINT m19_correction_refusal_reason CHECK(status<>'REJECTED' OR decision_note IS NOT NULL)
);
CREATE UNIQUE INDEX m19_correction_one_open ON medicuria_operations.m19_correction_requests(cell_id,facility_id,kind,subject_id) WHERE status='REQUESTED';
CREATE INDEX m19_correction_open ON medicuria_operations.m19_correction_requests(cell_id,facility_id,status,requested_at);
CREATE FUNCTION medicuria_operations.m19_correction_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE strip text[]:=ARRAY['status','version','decided_by','decided_at','decision_note'];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_correction_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'REQUESTED' OR NEW.version<>1 THEN RAISE EXCEPTION 'm19_correction_invalid_transition' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) OR NEW.version<>OLD.version+1 THEN
  RAISE EXCEPTION 'm19_correction_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='REQUESTED' AND NEW.status IN('APPROVED','REJECTED') THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_correction_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;
CREATE TRIGGER m19_correction_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.m19_correction_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_correction_guard();

-- Checked when the transaction ends, so the decision and the step it allows may be written in either order.
-- The consultation fee taken back by the service itself (principal ...019c) is no person's correction and is left out.
CREATE FUNCTION medicuria_operations.m19_second_person_check() RETURNS trigger LANGUAGE plpgsql AS $f$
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
CREATE CONSTRAINT TRIGGER m19_invoice_second_person AFTER UPDATE OF status ON medicuria_operations.m19_invoices DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW WHEN (NEW.status='CANCELLED' AND OLD.status<>'CANCELLED') EXECUTE FUNCTION medicuria_operations.m19_second_person_check();
CREATE CONSTRAINT TRIGGER m19_charge_second_person AFTER UPDATE OF status ON medicuria_operations.m19_charges DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW WHEN (NEW.status='REVERSED' AND OLD.status<>'REVERSED') EXECUTE FUNCTION medicuria_operations.m19_second_person_check();
CREATE CONSTRAINT TRIGGER m19_credit_note_second_person AFTER INSERT ON medicuria_operations.m19_credit_notes DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_second_person_check();
CREATE CONSTRAINT TRIGGER m19_transfer_second_person AFTER INSERT ON medicuria_operations.m19_treasury_transfers DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_second_person_check();
CREATE CONSTRAINT TRIGGER m19_payer_share_second_person AFTER INSERT ON medicuria_operations.m19_payer_allocations DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_second_person_check();

DO $g$
BEGIN
 ALTER TABLE medicuria_operations.m19_correction_requests ENABLE ROW LEVEL SECURITY;
 ALTER TABLE medicuria_operations.m19_correction_requests FORCE ROW LEVEL SECURITY;
 REVOKE ALL ON medicuria_operations.m19_correction_requests FROM PUBLIC;
 CREATE POLICY operations_scoped_domain ON medicuria_operations.m19_correction_requests FOR ALL TO medicuria_operations_runtime
  USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
  WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
 GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m19_correction_requests TO medicuria_operations_runtime;
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $g$;
COMMIT;
