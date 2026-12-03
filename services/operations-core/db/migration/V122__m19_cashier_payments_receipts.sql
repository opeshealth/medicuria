-- MEDICURIA M19 V122: cashier shifts, payments (idempotent by stable business key; gateway outcome UNKNOWN is a first-class
-- state), gateway attempt evidence and gap-free receipts. No payment provider is configured or invented here.
BEGIN;
CREATE TABLE medicuria_operations.m19_shifts(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 shift_id uuid NOT NULL,
 cashier_id uuid NOT NULL,
 currency char(3) NOT NULL,
 opening_float_minor bigint NOT NULL CHECK(opening_float_minor>=0),
 status varchar(8) NOT NULL DEFAULT 'OPEN' CHECK(status IN('OPEN','CLOSED')),
 opened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 counted_cash_minor bigint CHECK(counted_cash_minor>=0),
 expected_cash_minor bigint,
 variance_minor bigint,
 variance_reason varchar(240),
 closed_by uuid,closed_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 PRIMARY KEY(cell_id,facility_id,shift_id),
 FOREIGN KEY(cell_id,facility_id,currency) REFERENCES medicuria_operations.m19_currencies(cell_id,facility_id,code),
 CONSTRAINT m19_shift_closed_shape CHECK((status='CLOSED')=(closed_at IS NOT NULL AND closed_by IS NOT NULL AND counted_cash_minor IS NOT NULL
   AND expected_cash_minor IS NOT NULL AND variance_minor IS NOT NULL)),
 CONSTRAINT m19_shift_independent_close CHECK(closed_by IS NULL OR closed_by<>cashier_id),
 CONSTRAINT m19_shift_variance CHECK(variance_minor IS NULL OR variance_minor=counted_cash_minor-expected_cash_minor),
 CONSTRAINT m19_shift_variance_reason CHECK(variance_minor IS NULL OR variance_minor=0 OR (variance_reason IS NOT NULL AND length(btrim(variance_reason))>0))
);
CREATE UNIQUE INDEX m19_one_open_shift ON medicuria_operations.m19_shifts(cell_id,facility_id,cashier_id) WHERE status='OPEN';
CREATE FUNCTION medicuria_operations.m19_shift_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE strip text[]:=ARRAY['status','version','counted_cash_minor','expected_cash_minor','variance_minor','variance_reason','closed_by','closed_at'];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_shift_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) OR NEW.version<>OLD.version+1 THEN
  RAISE EXCEPTION 'm19_shift_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='OPEN' AND NEW.status='CLOSED' THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_shift_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;
CREATE TRIGGER m19_shift_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m19_shifts
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_shift_guard();

CREATE TABLE medicuria_operations.m19_payments(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 payment_id uuid NOT NULL,
 invoice_id uuid NOT NULL,
 shift_id uuid,
 tender_code varchar(40) NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor>0),
 currency char(3) NOT NULL,
 received_minor bigint CHECK(received_minor IS NULL OR received_minor>=amount_minor),   -- cash tendered; change = received - amount
 business_key varchar(120) NOT NULL CHECK(length(btrim(business_key))>0),
 external_ref varchar(120),
 gateway_ref varchar(160),
 status varchar(24) NOT NULL CHECK(status IN('INITIATED','UNKNOWN_PENDING_LOOKUP','CONFIRMED','FAILED')),
 receipt_number bigint,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 resolved_by uuid,resolved_at timestamptz,failure_code varchar(80),
 PRIMARY KEY(cell_id,facility_id,payment_id),
 UNIQUE(cell_id,facility_id,business_key),          -- H03: a stable business id can never produce a second charge
 UNIQUE(cell_id,facility_id,receipt_number),
 FOREIGN KEY(cell_id,facility_id,invoice_id) REFERENCES medicuria_operations.m19_invoices(cell_id,facility_id,invoice_id),
 FOREIGN KEY(cell_id,facility_id,shift_id) REFERENCES medicuria_operations.m19_shifts(cell_id,facility_id,shift_id),
 FOREIGN KEY(cell_id,facility_id,tender_code) REFERENCES medicuria_operations.m19_tender_types(cell_id,facility_id,code),
 CONSTRAINT m19_pay_confirmed_shape CHECK((status='CONFIRMED')=(receipt_number IS NOT NULL AND resolved_at IS NOT NULL)),
 CONSTRAINT m19_pay_failed_shape CHECK((status='FAILED')=(failure_code IS NOT NULL))
);
CREATE INDEX m19_pay_invoice ON medicuria_operations.m19_payments(cell_id,facility_id,invoice_id,status);
CREATE FUNCTION medicuria_operations.m19_payment_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE strip text[]:=ARRAY['status','version','receipt_number','gateway_ref','resolved_by','resolved_at','failure_code','received_minor'];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_payment_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) OR NEW.version<>OLD.version+1 THEN
  RAISE EXCEPTION 'm19_payment_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (OLD.status,NEW.status) IN(('INITIATED','CONFIRMED'),('INITIATED','FAILED'),('INITIATED','UNKNOWN_PENDING_LOOKUP'),
    ('UNKNOWN_PENDING_LOOKUP','CONFIRMED'),('UNKNOWN_PENDING_LOOKUP','FAILED')) THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_payment_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;
CREATE TRIGGER m19_payment_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m19_payments
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_payment_guard();
-- a CONFIRMED payment (inserted confirmed, or confirmed later) must carry its ledger journal in the same transaction
CREATE FUNCTION medicuria_operations.m19_payment_has_journal() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.status='CONFIRMED' AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_journals j WHERE j.cell_id=NEW.cell_id AND j.facility_id=NEW.facility_id
   AND j.source_type='PAYMENT' AND j.source_id=NEW.payment_id AND j.kind='PAYMENT') THEN
  RAISE EXCEPTION 'm19_payment_confirmed_without_journal' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NULL;
END $f$;
CREATE CONSTRAINT TRIGGER m19_payment_has_journal AFTER INSERT OR UPDATE OF status ON medicuria_operations.m19_payments
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_payment_has_journal();

CREATE TABLE medicuria_operations.m19_gateway_attempts(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 attempt_id uuid NOT NULL,
 payment_id uuid NOT NULL,
 kind varchar(8) NOT NULL CHECK(kind IN('CHARGE','LOOKUP')),
 outcome varchar(14) NOT NULL CHECK(outcome IN('CONFIRMED','DECLINED','TIMEOUT','ERROR','NOT_FOUND','NOT_CONFIGURED')),
 gateway_ref varchar(160),
 detail_code varchar(80),
 actor_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,attempt_id),
 FOREIGN KEY(cell_id,facility_id,payment_id) REFERENCES medicuria_operations.m19_payments(cell_id,facility_id,payment_id)
);
CREATE TABLE medicuria_operations.m19_receipts(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 receipt_number bigint NOT NULL,
 payment_id uuid NOT NULL,
 invoice_id uuid NOT NULL,
 invoice_number bigint NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor>0),
 currency char(3) NOT NULL,
 tender_code varchar(40) NOT NULL,
 received_minor bigint,change_minor bigint,
 balance_after_minor bigint NOT NULL CHECK(balance_after_minor>=0),
 issued_by uuid NOT NULL,
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,receipt_number),
 UNIQUE(cell_id,facility_id,payment_id),
 FOREIGN KEY(cell_id,facility_id,payment_id) REFERENCES medicuria_operations.m19_payments(cell_id,facility_id,payment_id)
);
CREATE TRIGGER m19_attempts_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m19_gateway_attempts
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();
CREATE TRIGGER m19_attempts_notrunc BEFORE TRUNCATE ON medicuria_operations.m19_gateway_attempts
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();
CREATE TRIGGER m19_receipts_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m19_receipts
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();
CREATE TRIGGER m19_receipts_notrunc BEFORE TRUNCATE ON medicuria_operations.m19_receipts
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();

DO $g$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['m19_shifts','m19_payments','m19_gateway_attempts','m19_receipts'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format($p$CREATE POLICY operations_scoped_domain ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime
   USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
   WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)$p$,t);
 END LOOP;
END $g$;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m19_shifts,medicuria_operations.m19_payments TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.m19_gateway_attempts,medicuria_operations.m19_receipts TO medicuria_operations_runtime;
COMMIT;
