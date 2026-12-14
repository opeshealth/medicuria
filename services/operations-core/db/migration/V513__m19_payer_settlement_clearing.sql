-- M19 V513: insurer settlements clear out of the clearing account (billing fault 4).
-- Settling a payer share posts Dr PAYER_SETTLEMENT_CLEARING / Cr PAYER_RECEIVABLE. Until now nothing ever moved that
-- clearing balance onward, so settled insurer money sat in clearing forever and the bank/momo account never showed it.
-- Clearing a settlement posts Dr the tender's ledger account (bank, mobile money, card settlement account configured by
-- the hospital) / Cr PAYER_SETTLEMENT_CLEARING, one append-only row per allocation. The tender account is the hospital's
-- own configuration (tender-types ledger_account_code); no account number is invented here (e.g. mobile money stays the
-- hospital's 5311/552 mapping until its accountant decides).
BEGIN;
DO $k$
DECLARE def text; vals text[];
BEGIN
 SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
  WHERE conrelid='medicuria_operations.m19_journals'::regclass AND conname='m19_journals_kind_check';
 SELECT array_agg(DISTINCT v ORDER BY v) INTO vals FROM (
  SELECT r.m[1] AS v FROM regexp_matches(def,'''([A-Z_]+)''','g') AS r(m)
  UNION SELECT unnest(string_to_array(substring(def from '\{([A-Z_,]*)\}'),',')) WHERE def LIKE '{%}'
  UNION SELECT 'PAYER_SETTLEMENT_CLEARING') s WHERE v IS NOT NULL AND v<>'';
 IF NOT ('PAYMENT'=ANY(vals) AND 'PAYER_SETTLEMENT'=ANY(vals) AND 'MANUAL_JOURNAL'=ANY(vals)) THEN RAISE EXCEPTION 'm19_journal_kinds_lost'; END IF;
 ALTER TABLE medicuria_operations.m19_journals DROP CONSTRAINT m19_journals_kind_check;
 EXECUTE format('ALTER TABLE medicuria_operations.m19_journals ADD CONSTRAINT m19_journals_kind_check CHECK(kind::text = ANY(%L::text[]))',vals);
END $k$;

CREATE TABLE medicuria_operations.m19_settlement_clearings(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 clearing_id uuid NOT NULL,
 allocation_id uuid NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor>0),
 currency char(3) NOT NULL,
 tender_code varchar(40) NOT NULL,
 settlement_ref varchar(160) NOT NULL CHECK(length(btrim(settlement_ref))>0),
 journal_id uuid NOT NULL,
 cleared_by uuid NOT NULL,
 cleared_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,clearing_id),
 FOREIGN KEY(cell_id,facility_id,allocation_id) REFERENCES medicuria_operations.m19_payer_allocations(cell_id,facility_id,allocation_id),
 FOREIGN KEY(cell_id,facility_id,journal_id) REFERENCES medicuria_operations.m19_journals(cell_id,facility_id,journal_id)
);
CREATE UNIQUE INDEX m19_settlement_clearings_allocation ON medicuria_operations.m19_settlement_clearings(cell_id,facility_id,allocation_id);
CREATE INDEX m19_settlement_clearings_tender ON medicuria_operations.m19_settlement_clearings(cell_id,facility_id,tender_code,cleared_at DESC);
CREATE FUNCTION medicuria_operations.m19_settlement_clearing_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 RAISE EXCEPTION 'm19_settlement_clearing_append_only' USING ERRCODE='integrity_constraint_violation';
END $f$;
CREATE TRIGGER m19_settlement_clearing_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m19_settlement_clearings
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_settlement_clearing_guard();

DO $g$
BEGIN
 ALTER TABLE medicuria_operations.m19_settlement_clearings ENABLE ROW LEVEL SECURITY;
 ALTER TABLE medicuria_operations.m19_settlement_clearings FORCE ROW LEVEL SECURITY;
 REVOKE ALL ON medicuria_operations.m19_settlement_clearings FROM PUBLIC;
 CREATE POLICY operations_scoped_domain ON medicuria_operations.m19_settlement_clearings FOR ALL TO medicuria_operations_runtime
  USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
  WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
 GRANT SELECT,INSERT ON medicuria_operations.m19_settlement_clearings TO medicuria_operations_runtime;
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $g$;
COMMIT;
