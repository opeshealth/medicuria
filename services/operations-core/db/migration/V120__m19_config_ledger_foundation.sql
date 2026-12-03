-- MEDICURIA M19 (charges, invoices, cashier, payment reconciliation) - V120: infrastructure, maker-checker CONFIGURATION
-- and the balanced double-entry LEDGER. Built at the product owner's direction; source for M19 was unknown (Issue #71).
-- NO currency, charge code, tariff price, tax rate, tender type, chart-of-accounts entry or posting account is seeded or
-- invented here: every one of those tables ships EMPTY and the workflows fail closed until a facility configures them
-- through independent maker-checker approval. Additive only. Apply with the migration role, never the runtime login.
BEGIN;

CREATE FUNCTION medicuria_operations.m19_forbid_mutation() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 RAISE EXCEPTION 'm19_append_only_record' USING ERRCODE='integrity_constraint_violation';
END $f$;

-- ---------------------------------------------------------------- idempotency, audit, outbox, counters
CREATE TABLE medicuria_operations.m19_commands(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,actor_id uuid NOT NULL,command_id uuid NOT NULL,
 request_hash char(64) NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 result jsonb CHECK(result IS NULL OR jsonb_typeof(result)='object'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,actor_id,command_id)
);
CREATE TABLE medicuria_operations.m19_audit_events(
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 entity_type varchar(40) NOT NULL,entity_id uuid NOT NULL,
 action varchar(64) NOT NULL,
 from_status varchar(40),to_status varchar(40),
 actor_id uuid NOT NULL,command_id uuid NOT NULL,
 detail_digest char(64) NOT NULL CHECK(detail_digest ~ '^[0-9a-f]{64}$'),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,event_id)
);
CREATE INDEX m19_audit_entity ON medicuria_operations.m19_audit_events(cell_id,facility_id,entity_type,entity_id,occurred_at);
CREATE TABLE medicuria_operations.m19_outbox(
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 entity_type varchar(40) NOT NULL,entity_id uuid NOT NULL,
 event_type varchar(64) NOT NULL,
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 published_at timestamptz,
 FOREIGN KEY(cell_id,facility_id,event_id) REFERENCES medicuria_operations.m19_audit_events(cell_id,facility_id,event_id)
);
CREATE INDEX m19_outbox_unpublished ON medicuria_operations.m19_outbox(created_at,event_id) WHERE published_at IS NULL;
-- gap-free per-facility document numbers (row-locked increment inside the issuing transaction)
CREATE TABLE medicuria_operations.m19_counters(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 kind varchar(16) NOT NULL CHECK(kind IN('INVOICE','RECEIPT')),
 last_value bigint NOT NULL DEFAULT 0 CHECK(last_value>=0),
 PRIMARY KEY(cell_id,facility_id,kind)
);

-- ---------------------------------------------------------------- maker-checker configuration (all ship EMPTY)
-- status lifecycle DRAFT -> ACTIVE (independent approver) -> RETIRED. Every other column is frozen once the row leaves DRAFT.
CREATE FUNCTION medicuria_operations.m19_config_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE strip text[]:=ARRAY['status','approved_by','approved_at','retired_at'];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_config_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) THEN
  RAISE EXCEPTION 'm19_config_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='DRAFT' AND NEW.status='ACTIVE' AND NEW.approved_by IS NOT NULL AND NEW.approved_by<>OLD.created_by THEN RETURN NEW; END IF;
 IF OLD.status='ACTIVE' AND NEW.status='RETIRED' AND NEW.retired_at IS NOT NULL
    AND NEW.approved_by IS NOT DISTINCT FROM OLD.approved_by THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_config_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;

CREATE TABLE medicuria_operations.m19_currencies(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 code char(3) NOT NULL CHECK(code ~ '^[A-Z]{3}$'),
 minor_digits smallint NOT NULL CHECK(minor_digits BETWEEN 0 AND 4),
 status varchar(10) NOT NULL DEFAULT 'DRAFT' CHECK(status IN('DRAFT','ACTIVE','RETIRED')),
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 approved_by uuid,approved_at timestamptz,retired_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,code),
 CONSTRAINT m19_currency_shape CHECK((status='DRAFT')=(approved_by IS NULL) AND (status='RETIRED')=(retired_at IS NOT NULL)),
 CONSTRAINT m19_currency_mc CHECK(approved_by IS NULL OR approved_by<>created_by)
);
CREATE TABLE medicuria_operations.m19_ledger_accounts(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 code varchar(40) NOT NULL CHECK(code ~ '^[A-Za-z0-9_.:-]{1,40}$'),
 name varchar(160) NOT NULL CHECK(length(btrim(name))>0),
 account_type varchar(10) NOT NULL CHECK(account_type IN('ASSET','LIABILITY','EQUITY','REVENUE','EXPENSE')),
 normal_side varchar(6) NOT NULL CHECK(normal_side IN('DEBIT','CREDIT')),
 status varchar(10) NOT NULL DEFAULT 'DRAFT' CHECK(status IN('DRAFT','ACTIVE','RETIRED')),
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 approved_by uuid,approved_at timestamptz,retired_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,code),
 CONSTRAINT m19_acct_shape CHECK((status='DRAFT')=(approved_by IS NULL) AND (status='RETIRED')=(retired_at IS NOT NULL)),
 CONSTRAINT m19_acct_mc CHECK(approved_by IS NULL OR approved_by<>created_by)
);
-- logical roles the ledger posts to; each role maps to a facility-chosen account (no default mapping exists)
CREATE TABLE medicuria_operations.m19_system_accounts(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 role varchar(32) NOT NULL CHECK(role IN('PATIENT_RECEIVABLE','PAYER_RECEIVABLE','PAYER_SETTLEMENT_CLEARING','TAX_PAYABLE')),
 account_code varchar(40) NOT NULL,
 status varchar(10) NOT NULL DEFAULT 'DRAFT' CHECK(status IN('DRAFT','ACTIVE','RETIRED')),
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 approved_by uuid,approved_at timestamptz,retired_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,role),
 FOREIGN KEY(cell_id,facility_id,account_code) REFERENCES medicuria_operations.m19_ledger_accounts(cell_id,facility_id,code),
 CONSTRAINT m19_sys_shape CHECK((status='DRAFT')=(approved_by IS NULL) AND (status='RETIRED')=(retired_at IS NOT NULL)),
 CONSTRAINT m19_sys_mc CHECK(approved_by IS NULL OR approved_by<>created_by)
);
CREATE TABLE medicuria_operations.m19_tax_rates(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 code varchar(40) NOT NULL CHECK(code ~ '^[A-Za-z0-9_.:-]{1,40}$'),
 rate_bp integer NOT NULL CHECK(rate_bp BETWEEN 0 AND 100000),
 basis_ref varchar(160) NOT NULL CHECK(length(btrim(basis_ref))>0),
 status varchar(10) NOT NULL DEFAULT 'DRAFT' CHECK(status IN('DRAFT','ACTIVE','RETIRED')),
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 approved_by uuid,approved_at timestamptz,retired_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,code),
 CONSTRAINT m19_tax_shape CHECK((status='DRAFT')=(approved_by IS NULL) AND (status='RETIRED')=(retired_at IS NOT NULL)),
 CONSTRAINT m19_tax_mc CHECK(approved_by IS NULL OR approved_by<>created_by)
);
CREATE TABLE medicuria_operations.m19_charge_codes(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 code varchar(40) NOT NULL CHECK(code ~ '^[A-Za-z0-9_.:-]{1,40}$'),
 description varchar(240) NOT NULL CHECK(length(btrim(description))>0),
 currency char(3) NOT NULL,
 tax_code varchar(40),
 revenue_account_code varchar(40) NOT NULL,
 status varchar(10) NOT NULL DEFAULT 'DRAFT' CHECK(status IN('DRAFT','ACTIVE','RETIRED')),
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 approved_by uuid,approved_at timestamptz,retired_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,code),
 FOREIGN KEY(cell_id,facility_id,currency) REFERENCES medicuria_operations.m19_currencies(cell_id,facility_id,code),
 FOREIGN KEY(cell_id,facility_id,tax_code) REFERENCES medicuria_operations.m19_tax_rates(cell_id,facility_id,code),
 FOREIGN KEY(cell_id,facility_id,revenue_account_code) REFERENCES medicuria_operations.m19_ledger_accounts(cell_id,facility_id,code),
 CONSTRAINT m19_cc_shape CHECK((status='DRAFT')=(approved_by IS NULL) AND (status='RETIRED')=(retired_at IS NOT NULL)),
 CONSTRAINT m19_cc_mc CHECK(approved_by IS NULL OR approved_by<>created_by)
);
CREATE TABLE medicuria_operations.m19_tariff_prices(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 price_id uuid NOT NULL,
 charge_code varchar(40) NOT NULL,
 currency char(3) NOT NULL,
 unit_price_minor bigint NOT NULL CHECK(unit_price_minor>=0),
 effective_from timestamptz NOT NULL,
 effective_until timestamptz,
 basis_ref varchar(160) NOT NULL CHECK(length(btrim(basis_ref))>0),
 status varchar(10) NOT NULL DEFAULT 'DRAFT' CHECK(status IN('DRAFT','ACTIVE','RETIRED')),
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 approved_by uuid,approved_at timestamptz,retired_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,price_id),
 FOREIGN KEY(cell_id,facility_id,charge_code) REFERENCES medicuria_operations.m19_charge_codes(cell_id,facility_id,code),
 CONSTRAINT m19_tp_window CHECK(effective_until IS NULL OR effective_until>effective_from),
 CONSTRAINT m19_tp_shape CHECK((status='DRAFT')=(approved_by IS NULL) AND (status='RETIRED')=(retired_at IS NOT NULL)),
 CONSTRAINT m19_tp_mc CHECK(approved_by IS NULL OR approved_by<>created_by)
);
-- a charge code can have at most one ACTIVE price for any instant (checked when a price becomes ACTIVE)
CREATE FUNCTION medicuria_operations.m19_tariff_overlap() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.status='ACTIVE' AND EXISTS(SELECT 1 FROM medicuria_operations.m19_tariff_prices p
   WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id AND p.charge_code=NEW.charge_code
   AND p.status='ACTIVE' AND p.price_id<>NEW.price_id
   AND tstzrange(p.effective_from,p.effective_until)&&tstzrange(NEW.effective_from,NEW.effective_until)) THEN
  RAISE EXCEPTION 'm19_tariff_window_overlap' USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m19_tariff_overlap BEFORE INSERT OR UPDATE ON medicuria_operations.m19_tariff_prices
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_tariff_overlap();
-- a tariff price must use the charge code's currency
CREATE FUNCTION medicuria_operations.m19_tariff_currency() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_charge_codes c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id
   AND c.code=NEW.charge_code AND c.currency=NEW.currency) THEN
  RAISE EXCEPTION 'm19_tariff_currency_mismatch' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m19_tariff_currency BEFORE INSERT ON medicuria_operations.m19_tariff_prices
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_tariff_currency();

CREATE TABLE medicuria_operations.m19_tender_types(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 code varchar(40) NOT NULL CHECK(code ~ '^[A-Za-z0-9_.:-]{1,40}$'),
 kind varchar(16) NOT NULL CHECK(kind IN('CASH','CARD','MOBILE_MONEY','BANK_TRANSFER','OTHER')),
 requires_gateway boolean NOT NULL DEFAULT false,
 ledger_account_code varchar(40) NOT NULL,
 status varchar(10) NOT NULL DEFAULT 'DRAFT' CHECK(status IN('DRAFT','ACTIVE','RETIRED')),
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 approved_by uuid,approved_at timestamptz,retired_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,code),
 FOREIGN KEY(cell_id,facility_id,ledger_account_code) REFERENCES medicuria_operations.m19_ledger_accounts(cell_id,facility_id,code),
 CONSTRAINT m19_tt_cash_no_gateway CHECK(kind<>'CASH' OR NOT requires_gateway),
 CONSTRAINT m19_tt_shape CHECK((status='DRAFT')=(approved_by IS NULL) AND (status='RETIRED')=(retired_at IS NOT NULL)),
 CONSTRAINT m19_tt_mc CHECK(approved_by IS NULL OR approved_by<>created_by)
);
DO $g$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['m19_currencies','m19_ledger_accounts','m19_system_accounts','m19_tax_rates',
   'm19_charge_codes','m19_tariff_prices','m19_tender_types'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON medicuria_operations.%I FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_config_guard()',t||'_guard',t);
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON medicuria_operations.%I FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation()',t||'_notrunc',t);
 END LOOP;
END $g$;

-- ---------------------------------------------------------------- balanced double-entry ledger (append-only)
CREATE TABLE medicuria_operations.m19_journals(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 journal_id uuid NOT NULL,
 kind varchar(32) NOT NULL CHECK(kind IN('CHARGE_POST','CHARGE_REVERSAL','PAYMENT','REFUND','PAYER_ALLOCATION','PAYER_ALLOCATION_RELEASE','PAYER_SETTLEMENT')),
 source_type varchar(32) NOT NULL,source_id uuid NOT NULL,
 currency char(3) NOT NULL,
 reverses_journal_id uuid,
 posted_by uuid NOT NULL,
 posted_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(cell_id,facility_id,journal_id),
 UNIQUE(cell_id,facility_id,source_type,source_id,kind),
 FOREIGN KEY(cell_id,facility_id,currency) REFERENCES medicuria_operations.m19_currencies(cell_id,facility_id,code),
 FOREIGN KEY(cell_id,facility_id,reverses_journal_id) REFERENCES medicuria_operations.m19_journals(cell_id,facility_id,journal_id)
);
CREATE TABLE medicuria_operations.m19_journal_lines(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 journal_id uuid NOT NULL,line_no smallint NOT NULL CHECK(line_no>=1),
 account_code varchar(40) NOT NULL,
 debit_minor bigint NOT NULL DEFAULT 0 CHECK(debit_minor>=0),
 credit_minor bigint NOT NULL DEFAULT 0 CHECK(credit_minor>=0),
 PRIMARY KEY(cell_id,facility_id,journal_id,line_no),
 FOREIGN KEY(cell_id,facility_id,journal_id) REFERENCES medicuria_operations.m19_journals(cell_id,facility_id,journal_id),
 FOREIGN KEY(cell_id,facility_id,account_code) REFERENCES medicuria_operations.m19_ledger_accounts(cell_id,facility_id,code),
 CONSTRAINT m19_line_one_side CHECK((debit_minor>0)<>(credit_minor>0))
);
CREATE INDEX m19_lines_account ON medicuria_operations.m19_journal_lines(cell_id,facility_id,account_code);
-- lines may only be added in the SAME transaction that created the journal, and every journal must balance at commit
CREATE FUNCTION medicuria_operations.m19_line_same_txn() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_journals j WHERE j.cell_id=NEW.cell_id AND j.facility_id=NEW.facility_id
   AND j.journal_id=NEW.journal_id AND j.posted_at=now()) THEN
  RAISE EXCEPTION 'm19_journal_closed' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m19_line_same_txn BEFORE INSERT ON medicuria_operations.m19_journal_lines
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_line_same_txn();
CREATE FUNCTION medicuria_operations.m19_journal_balanced() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE d bigint;c bigint;n integer;
BEGIN
 SELECT COALESCE(sum(debit_minor),0),COALESCE(sum(credit_minor),0),count(*) INTO d,c,n
  FROM medicuria_operations.m19_journal_lines WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND journal_id=NEW.journal_id;
 IF n<2 OR d<>c OR d=0 THEN RAISE EXCEPTION 'm19_journal_unbalanced' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NULL;
END $f$;
CREATE CONSTRAINT TRIGGER m19_journal_balanced AFTER INSERT ON medicuria_operations.m19_journals
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_journal_balanced();
CREATE CONSTRAINT TRIGGER m19_line_balanced AFTER INSERT ON medicuria_operations.m19_journal_lines
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_journal_balanced();

DO $g$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['m19_journals','m19_journal_lines','m19_audit_events'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON medicuria_operations.%I FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation()',t||'_append_only',t);
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON medicuria_operations.%I FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation()',t||'_notrunc',t);
 END LOOP;
END $g$;
-- the outbox may only gain a published_at stamp
CREATE FUNCTION medicuria_operations.m19_outbox_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='UPDATE' AND OLD.published_at IS NULL AND NEW.published_at IS NOT NULL
    AND (to_jsonb(NEW)-'published_at')=(to_jsonb(OLD)-'published_at') THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_outbox_append_only' USING ERRCODE='integrity_constraint_violation';
END $f$;
CREATE TRIGGER m19_outbox_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m19_outbox
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_outbox_guard();
CREATE TRIGGER m19_outbox_notrunc BEFORE TRUNCATE ON medicuria_operations.m19_outbox
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();

-- ---------------------------------------------------------------- FORCE RLS + least-privilege grants
DO $g$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['m19_commands','m19_audit_events','m19_outbox','m19_counters','m19_currencies','m19_ledger_accounts',
   'm19_system_accounts','m19_tax_rates','m19_charge_codes','m19_tariff_prices','m19_tender_types','m19_journals','m19_journal_lines'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format($p$CREATE POLICY operations_scoped_domain ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime
   USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
   WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)$p$,t);
 END LOOP;
END $g$;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m19_commands,medicuria_operations.m19_counters,
 medicuria_operations.m19_currencies,medicuria_operations.m19_ledger_accounts,medicuria_operations.m19_system_accounts,
 medicuria_operations.m19_tax_rates,medicuria_operations.m19_charge_codes,medicuria_operations.m19_tariff_prices,
 medicuria_operations.m19_tender_types TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.m19_audit_events,medicuria_operations.m19_journals,medicuria_operations.m19_journal_lines TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.m19_outbox TO medicuria_operations_runtime;
GRANT UPDATE(published_at) ON medicuria_operations.m19_outbox TO medicuria_operations_runtime;
COMMIT;
