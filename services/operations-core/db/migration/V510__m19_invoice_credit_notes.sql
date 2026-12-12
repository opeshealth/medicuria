-- MEDICURIA M19 - V510: invoice credit notes and manual (non-cash) payment references.
-- Built at the product owner's direction (2026-12-11); source for M19 was unknown (Issue #71). Additive except the two invoice balance
-- constraints, which are replaced so a credit counts toward settlement exactly like a payment or a settled payer share.
--  * m19_invoices.credited_minor: total of the credit notes of the invoice. It is 0 while DRAFT and, after issue, only ever grows, and only
--    while the invoice is ISSUED (the credit-note path). Open balance = total - paid - payer_allocated - credited.
--  * m19_invoice_credit_notes: insert-only register (gap-free number from m19_counters kind CREDIT_NOTE, balanced CREDIT_NOTE journal).
--  * m19_manual_payment_refs: one row per (tender, external reference) of a manually recorded non-cash payment, so the same bank or mobile
--    money reference can never be recorded twice in the facility.
BEGIN;
ALTER TABLE medicuria_operations.m19_invoices ADD COLUMN credited_minor bigint NOT NULL DEFAULT 0;
ALTER TABLE medicuria_operations.m19_invoices ADD CONSTRAINT m19_inv_credited_nonneg CHECK(credited_minor>=0);
ALTER TABLE medicuria_operations.m19_invoices ADD CONSTRAINT m19_inv_credit_after_issue CHECK(status<>'DRAFT' OR credited_minor=0);
ALTER TABLE medicuria_operations.m19_invoices DROP CONSTRAINT m19_inv_payer_bounds;
ALTER TABLE medicuria_operations.m19_invoices ADD CONSTRAINT m19_inv_payer_bounds
 CHECK(payer_settled_minor<=payer_allocated_minor AND paid_minor+payer_allocated_minor+credited_minor<=total_minor);
ALTER TABLE medicuria_operations.m19_invoices DROP CONSTRAINT m19_inv_settled_balance;
ALTER TABLE medicuria_operations.m19_invoices ADD CONSTRAINT m19_inv_settled_balance
 CHECK(status<>'SETTLED' OR paid_minor+payer_settled_minor+credited_minor=total_minor);

-- Narrow companion of m19_invoice_guard (V121, unchanged): credited_minor may change only upward and only on an ISSUED invoice.
CREATE FUNCTION medicuria_operations.m19_invoice_credit_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.credited_minor IS DISTINCT FROM OLD.credited_minor
    AND (OLD.status<>'ISSUED' OR NEW.status<>'ISSUED' OR NEW.credited_minor<OLD.credited_minor) THEN
  RAISE EXCEPTION 'm19_invoice_credit_invalid' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m19_invoice_credit_guard BEFORE UPDATE ON medicuria_operations.m19_invoices
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_invoice_credit_guard();

-- Journal and counter kinds: append CREDIT_NOTE to whatever the current CHECK allows (V507 pattern).
DO $k$
DECLARE def text; vals text[];
BEGIN
 SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
  WHERE conrelid='medicuria_operations.m19_journals'::regclass AND conname='m19_journals_kind_check';
 SELECT array_agg(DISTINCT v ORDER BY v) INTO vals FROM (
  SELECT r.m[1] AS v FROM regexp_matches(def,'''([A-Z_]+)''','g') AS r(m) UNION SELECT 'CREDIT_NOTE') s;
 ALTER TABLE medicuria_operations.m19_journals DROP CONSTRAINT m19_journals_kind_check;
 EXECUTE format('ALTER TABLE medicuria_operations.m19_journals ADD CONSTRAINT m19_journals_kind_check CHECK(kind::text = ANY(%L::text[]))',vals);

 SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
  WHERE conrelid='medicuria_operations.m19_counters'::regclass AND conname='m19_counters_kind_check';
 SELECT array_agg(DISTINCT v ORDER BY v) INTO vals FROM (
  SELECT r.m[1] AS v FROM regexp_matches(def,'''([A-Z_]+)''','g') AS r(m) UNION SELECT 'CREDIT_NOTE') s;
 ALTER TABLE medicuria_operations.m19_counters DROP CONSTRAINT m19_counters_kind_check;
 EXECUTE format('ALTER TABLE medicuria_operations.m19_counters ADD CONSTRAINT m19_counters_kind_check CHECK(kind::text = ANY(%L::text[]))',vals);
END $k$;

CREATE TABLE medicuria_operations.m19_invoice_credit_notes(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 credit_note_id uuid NOT NULL,
 credit_note_number bigint NOT NULL CHECK(credit_note_number>=1),
 invoice_id uuid NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor>0),
 currency char(3) NOT NULL,
 reason varchar(240) NOT NULL CHECK(length(btrim(reason))>0),
 journal_id uuid NOT NULL,
 issued_by uuid NOT NULL,
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,credit_note_id),
 UNIQUE(cell_id,facility_id,credit_note_number),
 FOREIGN KEY(cell_id,facility_id,invoice_id) REFERENCES medicuria_operations.m19_invoices(cell_id,facility_id,invoice_id),
 FOREIGN KEY(cell_id,facility_id,journal_id) REFERENCES medicuria_operations.m19_journals(cell_id,facility_id,journal_id),
 FOREIGN KEY(cell_id,facility_id,currency) REFERENCES medicuria_operations.m19_currencies(cell_id,facility_id,code)
);
CREATE INDEX m19_icn_invoice ON medicuria_operations.m19_invoice_credit_notes(cell_id,facility_id,invoice_id);
CREATE INDEX m19_icn_journal ON medicuria_operations.m19_invoice_credit_notes(cell_id,facility_id,journal_id);
CREATE INDEX m19_icn_currency ON medicuria_operations.m19_invoice_credit_notes(cell_id,facility_id,currency);
CREATE TRIGGER m19_invoice_credit_notes_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m19_invoice_credit_notes
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();
CREATE TRIGGER m19_invoice_credit_notes_notrunc BEFORE TRUNCATE ON medicuria_operations.m19_invoice_credit_notes
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();

CREATE TABLE medicuria_operations.m19_manual_payment_refs(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 tender_code varchar(40) NOT NULL,
 external_ref varchar(120) NOT NULL CHECK(length(btrim(external_ref))>0),
 payment_id uuid NOT NULL,
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,tender_code,external_ref),
 UNIQUE(cell_id,facility_id,payment_id),
 FOREIGN KEY(cell_id,facility_id,tender_code) REFERENCES medicuria_operations.m19_tender_types(cell_id,facility_id,code),
 FOREIGN KEY(cell_id,facility_id,payment_id) REFERENCES medicuria_operations.m19_payments(cell_id,facility_id,payment_id)
);
CREATE TRIGGER m19_manual_payment_refs_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m19_manual_payment_refs
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();
CREATE TRIGGER m19_manual_payment_refs_notrunc BEFORE TRUNCATE ON medicuria_operations.m19_manual_payment_refs
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();

-- DOC-M19-06 (refund and credit note) also prints an invoice credit note.
ALTER TABLE medicuria_operations.m19_print_documents DROP CONSTRAINT m19_print_documents_source_type_check;
ALTER TABLE medicuria_operations.m19_print_documents DROP CONSTRAINT m19_pd_source;
ALTER TABLE medicuria_operations.m19_print_documents ADD CONSTRAINT m19_print_documents_source_type_check
 CHECK(source_type IN('INVOICE','PAYMENT','ACCOUNT','SHIFT','CHARGE_SET','REFUND','FACILITY_PERIOD',
  'DEPOSIT','ACCOUNT_PREVIEW','CLEARANCE','LEDGER_SNAPSHOT','EXPENSE','CREDIT_NOTE'));
ALTER TABLE medicuria_operations.m19_print_documents ADD CONSTRAINT m19_pd_source CHECK(
 (doc_code='P10' AND source_type='INVOICE') OR (doc_code='P11' AND source_type='PAYMENT') OR (doc_code='DOC-M19-07' AND source_type='ACCOUNT')
 OR (doc_code='DOC-M19-03' AND source_type='SHIFT') OR (doc_code='DOC-M19-04' AND source_type='CHARGE_SET')
 OR (doc_code='DOC-M19-05' AND source_type='PAYMENT') OR (doc_code IN('DOC-M19-06','DOC-M19-08') AND source_type='REFUND')
 OR (doc_code='DOC-M19-06' AND source_type='CREDIT_NOTE')
 OR (doc_code='DOC-M19-09' AND source_type='FACILITY_PERIOD')
 OR (doc_code='DOC-M19-10' AND source_type='DEPOSIT') OR (doc_code='DOC-M19-11' AND source_type='ACCOUNT_PREVIEW')
 OR (doc_code='DOC-M19-12' AND source_type='CLEARANCE') OR (doc_code='DOC-M19-13' AND source_type='LEDGER_SNAPSHOT')
 OR (doc_code='DOC-M19-14' AND source_type='EXPENSE'));

DO $g$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['m19_invoice_credit_notes','m19_manual_payment_refs'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format('CREATE POLICY operations_scoped_domain ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',t);
 END LOOP;
 GRANT SELECT,INSERT ON medicuria_operations.m19_invoice_credit_notes,medicuria_operations.m19_manual_payment_refs TO medicuria_operations_runtime;
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $g$;
COMMIT;
