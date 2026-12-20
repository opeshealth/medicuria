-- Stores journal posted to finance (drawn stock office "Finance posting preview", 7-D002). The journal of one month and currency is
-- computed from the stock ledger and posted once, only after the month is closed (and signed by a second person when the hospital keeps
-- that setting, stamped on the row). The hand-off to finance is the operations outbox event written in the same transaction; the row
-- names it. Postings are never edited or deleted. Every line is a double entry (debit account, credit account, amount), so the journal
-- always balances; the total must equal the sum of its lines. FORCE row-level security per hospital cell and facility.
BEGIN;

CREATE TABLE medicuria_operations.stock_journal_postings(
 posting_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 period_month date NOT NULL CHECK(period_month=date_trunc('month',period_month)::date),
 currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 lines jsonb NOT NULL CHECK(jsonb_typeof(lines)='array' AND jsonb_array_length(lines) BETWEEN 1 AND 2000),
 total_minor bigint NOT NULL CHECK(total_minor>0),
 unvalued_movements integer NOT NULL DEFAULT 0 CHECK(unvalued_movements>=0),
 signed_period_required boolean NOT NULL,
 outbox_event_id uuid NOT NULL REFERENCES medicuria_operations.outbox(event_id),
 posted_by uuid NOT NULL,
 command_id uuid NOT NULL,
 posted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,period_month,currency),
 UNIQUE(cell_id,facility_id,posted_by,command_id,currency)
);

CREATE FUNCTION medicuria_operations.stock_journal_postings_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'stock_journal_posting_append_only' USING ERRCODE='42501'; END $$;
CREATE TRIGGER stock_journal_postings_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.stock_journal_postings
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stock_journal_postings_append_only();

CREATE FUNCTION medicuria_operations.stock_journal_posting_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p record; l jsonb; s bigint := 0;
BEGIN
 SELECT state,signed_by INTO p FROM medicuria_operations.stock_periods
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND period_month=NEW.period_month;
 IF p IS NULL OR p.state<>'CLOSED' THEN RAISE EXCEPTION 'period_not_closed' USING ERRCODE='23514'; END IF;
 IF NEW.signed_period_required AND p.signed_by IS NULL THEN RAISE EXCEPTION 'period_not_signed' USING ERRCODE='23514'; END IF;
 FOR l IN SELECT * FROM jsonb_array_elements(NEW.lines) LOOP
  IF jsonb_typeof(l->'amountMinor')<>'number' OR (l->>'amountMinor')::numeric<=0
     OR coalesce(l->>'debitAccount','')='' OR coalesce(l->>'creditAccount','')=''
     OR l->>'debitAccount'=l->>'creditAccount' THEN
   RAISE EXCEPTION 'stock_journal_line_invalid' USING ERRCODE='23514';
  END IF;
  s := s + (l->>'amountMinor')::bigint;
 END LOOP;
 IF s<>NEW.total_minor THEN RAISE EXCEPTION 'stock_journal_unbalanced' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER stock_journal_posting_check BEFORE INSERT ON medicuria_operations.stock_journal_postings
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stock_journal_posting_check();

ALTER TABLE medicuria_operations.stock_journal_postings ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.stock_journal_postings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.stock_journal_postings FROM PUBLIC;
CREATE POLICY operations_scoped_m22 ON medicuria_operations.stock_journal_postings FOR ALL TO medicuria_operations_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.stock_journal_postings TO medicuria_operations_runtime;

SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
