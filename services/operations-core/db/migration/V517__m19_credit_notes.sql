-- M19 V517: credit notes and reversing a charge already on a draft invoice (billing fault 11: a mistaken charge cannot be removed).
-- Money is never edited: a credit note is a new append-only row with its own balanced reversing journal
-- (Dr the revenue account(s) of the credited invoice lines and Dr TAX_PAYABLE for the tax share / Cr PATIENT_RECEIVABLE),
-- the tax share split pro-rata over the lines it credits. The invoice's credited_minor only grows; its totals stay frozen.
-- A credit note needs an ISSUED (or SETTLED after a refund reopened it) invoice and cannot exceed what the patient still owes
-- on it (total - paid - payer allocated - already credited). A mistaken charge on a DRAFT invoice is removed by reversing its
-- posting journal (the existing charge reversal), never by deleting a line.
BEGIN;
DO $k$
DECLARE def text; vals text[];
BEGIN
 SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
  WHERE conrelid='medicuria_operations.m19_journals'::regclass AND conname='m19_journals_kind_check';
 SELECT array_agg(DISTINCT v ORDER BY v) INTO vals FROM (
  SELECT r.m[1] AS v FROM regexp_matches(def,'''([A-Z_]+)''','g') AS r(m)
  UNION SELECT unnest(string_to_array(substring(def from '\{([A-Z_,]*)\}'),',')) WHERE def LIKE '{%}'
  UNION SELECT 'CREDIT_NOTE') s WHERE v IS NOT NULL AND v<>'';
 IF NOT ('PAYMENT'=ANY(vals) AND 'MANUAL_JOURNAL'=ANY(vals) AND 'CHARGE_POST'=ANY(vals)) THEN RAISE EXCEPTION 'm19_journal_kinds_lost'; END IF;
 ALTER TABLE medicuria_operations.m19_journals DROP CONSTRAINT m19_journals_kind_check;
 EXECUTE format('ALTER TABLE medicuria_operations.m19_journals ADD CONSTRAINT m19_journals_kind_check CHECK(kind::text = ANY(%L::text[]))',vals);

 SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
  WHERE conrelid='medicuria_operations.m19_counters'::regclass AND conname='m19_counters_kind_check';
 SELECT array_agg(DISTINCT v ORDER BY v) INTO vals FROM (
  SELECT r.m[1] AS v FROM regexp_matches(def,'''([A-Z_]+)''','g') AS r(m)
  UNION SELECT unnest(string_to_array(substring(def from '\{([A-Z_,]*)\}'),',')) WHERE def LIKE '{%}'
  UNION SELECT 'CREDIT_NOTE') s WHERE v IS NOT NULL AND v<>'';
 IF NOT ('INVOICE'=ANY(vals) AND 'RECEIPT'=ANY(vals)) THEN RAISE EXCEPTION 'm19_counter_kinds_lost'; END IF;
 ALTER TABLE medicuria_operations.m19_counters DROP CONSTRAINT m19_counters_kind_check;
 EXECUTE format('ALTER TABLE medicuria_operations.m19_counters ADD CONSTRAINT m19_counters_kind_check CHECK(kind::text = ANY(%L::text[]))',vals);
END $k$;

ALTER TABLE medicuria_operations.m19_invoices ADD COLUMN credited_minor bigint NOT NULL DEFAULT 0 CHECK(credited_minor>=0);

CREATE TABLE medicuria_operations.m19_credit_notes(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 credit_note_id uuid NOT NULL,
 credit_note_number bigint NOT NULL,
 invoice_id uuid NOT NULL,
 account_id uuid NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor>0),
 currency char(3) NOT NULL,
 reason varchar(240) NOT NULL CHECK(length(btrim(reason))>0),
 net_minor bigint NOT NULL CHECK(net_minor>=0),
 tax_minor bigint NOT NULL CHECK(tax_minor>=0),
 journal_id uuid NOT NULL,
 credited_by uuid NOT NULL,
 credited_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,credit_note_id),
 UNIQUE(cell_id,facility_id,credit_note_number),
 FOREIGN KEY(cell_id,facility_id,invoice_id) REFERENCES medicuria_operations.m19_invoices(cell_id,facility_id,invoice_id),
 FOREIGN KEY(cell_id,facility_id,account_id) REFERENCES medicuria_operations.m19_accounts(cell_id,facility_id,account_id),
 FOREIGN KEY(cell_id,facility_id,journal_id) REFERENCES medicuria_operations.m19_journals(cell_id,facility_id,journal_id),
 CONSTRAINT m19_credit_note_split CHECK(net_minor+tax_minor=amount_minor)
);
CREATE INDEX m19_credit_notes_invoice ON medicuria_operations.m19_credit_notes(cell_id,facility_id,invoice_id);
CREATE FUNCTION medicuria_operations.m19_credit_note_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 RAISE EXCEPTION 'm19_credit_note_append_only' USING ERRCODE='integrity_constraint_violation';
END $f$;
CREATE TRIGGER m19_credit_note_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m19_credit_notes
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_credit_note_guard();

-- The invoice guard gains one freedom only: credited_minor may grow (a credit note), never shrink; totals stay frozen after DRAFT.
CREATE OR REPLACE FUNCTION medicuria_operations.m19_invoice_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_invoice_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'm19_invoice_version' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.cell_id<>OLD.cell_id OR NEW.facility_id<>OLD.facility_id OR NEW.account_id<>OLD.account_id
    OR NEW.currency<>OLD.currency OR NEW.drafted_by<>OLD.drafted_by THEN
   RAISE EXCEPTION 'm19_invoice_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.credited_minor<OLD.credited_minor THEN RAISE EXCEPTION 'm19_invoice_credited_shrinks' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status<>'DRAFT' AND (NEW.subtotal_minor<>OLD.subtotal_minor OR NEW.tax_minor<>OLD.tax_minor OR NEW.invoice_number IS DISTINCT FROM OLD.invoice_number) THEN
  RAISE EXCEPTION 'm19_invoice_totals_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status=NEW.status AND OLD.status IN('DRAFT','ISSUED','SETTLED') THEN RETURN NEW; END IF;
 IF (OLD.status,NEW.status) IN(('DRAFT','ISSUED'),('ISSUED','SETTLED'),('SETTLED','ISSUED'),('DRAFT','CANCELLED'),('ISSUED','CANCELLED')) THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_invoice_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;

DO $g$
BEGIN
 ALTER TABLE medicuria_operations.m19_credit_notes ENABLE ROW LEVEL SECURITY;
 ALTER TABLE medicuria_operations.m19_credit_notes FORCE ROW LEVEL SECURITY;
 REVOKE ALL ON medicuria_operations.m19_credit_notes FROM PUBLIC;
 CREATE POLICY operations_scoped_domain ON medicuria_operations.m19_credit_notes FOR ALL TO medicuria_operations_runtime
  USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
  WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
 GRANT SELECT,INSERT ON medicuria_operations.m19_credit_notes TO medicuria_operations_runtime;
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $g$;
COMMIT;
