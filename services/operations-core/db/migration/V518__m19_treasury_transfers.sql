-- M19 V518: moving money between the hospital's own accounts (deposit to bank, internal transfer, petty cash).
-- One append-only row and one balanced journal per movement: Dr the destination account / Cr the source account, both
-- ACTIVE ledger accounts chosen by the person moving the money (the tender-type mapping stays the hospital's configuration;
-- no account number, 5311 or 552 included, is invented here). A cash deposit to the bank takes it out of the cashier's own
-- open drawer, so expected cash falls by the same amount; the slip prints from the transfer row (DOC-M19-21/22).
BEGIN;
DO $k$
DECLARE def text; vals text[];
BEGIN
 SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
  WHERE conrelid='medicuria_operations.m19_journals'::regclass AND conname='m19_journals_kind_check';
 SELECT array_agg(DISTINCT v ORDER BY v) INTO vals FROM (
  SELECT r.m[1] AS v FROM regexp_matches(def,'''([A-Z_]+)''','g') AS r(m)
  UNION SELECT unnest(string_to_array(substring(def from '\{([A-Z_,]*)\}'),',')) WHERE def LIKE '{%}'
  UNION SELECT 'TREASURY_TRANSFER') s WHERE v IS NOT NULL AND v<>'';
 IF NOT ('PAYMENT'=ANY(vals) AND 'MANUAL_JOURNAL'=ANY(vals)) THEN RAISE EXCEPTION 'm19_journal_kinds_lost'; END IF;
 ALTER TABLE medicuria_operations.m19_journals DROP CONSTRAINT m19_journals_kind_check;
 EXECUTE format('ALTER TABLE medicuria_operations.m19_journals ADD CONSTRAINT m19_journals_kind_check CHECK(kind::text = ANY(%L::text[]))',vals);
END $k$;

CREATE TABLE medicuria_operations.m19_treasury_transfers(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 transfer_id uuid NOT NULL,
 kind varchar(20) NOT NULL CHECK(kind IN('BANK_DEPOSIT','INTERNAL_TRANSFER','PETTY_CASH')),
 from_account_code varchar(40) NOT NULL,
 to_account_code varchar(40) NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor>0),
 currency char(3) NOT NULL,
 reference varchar(160) NOT NULL CHECK(length(btrim(reference))>0),
 shift_id uuid,
 journal_id uuid NOT NULL,
 moved_by uuid NOT NULL,
 moved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,transfer_id),
 FOREIGN KEY(cell_id,facility_id,from_account_code) REFERENCES medicuria_operations.m19_ledger_accounts(cell_id,facility_id,code),
 FOREIGN KEY(cell_id,facility_id,to_account_code) REFERENCES medicuria_operations.m19_ledger_accounts(cell_id,facility_id,code),
 FOREIGN KEY(cell_id,facility_id,shift_id) REFERENCES medicuria_operations.m19_shifts(cell_id,facility_id,shift_id),
 FOREIGN KEY(cell_id,facility_id,journal_id) REFERENCES medicuria_operations.m19_journals(cell_id,facility_id,journal_id),
 CONSTRAINT m19_treasury_transfer_accounts CHECK(from_account_code<>to_account_code)
);
CREATE INDEX m19_treasury_transfers_shift ON medicuria_operations.m19_treasury_transfers(cell_id,facility_id,shift_id);
CREATE INDEX m19_treasury_transfers_recent ON medicuria_operations.m19_treasury_transfers(cell_id,facility_id,moved_at DESC);
CREATE FUNCTION medicuria_operations.m19_treasury_transfer_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 RAISE EXCEPTION 'm19_treasury_transfer_append_only' USING ERRCODE='integrity_constraint_violation';
END $f$;
CREATE TRIGGER m19_treasury_transfer_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m19_treasury_transfers
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_treasury_transfer_guard();

DO $g$
BEGIN
 ALTER TABLE medicuria_operations.m19_treasury_transfers ENABLE ROW LEVEL SECURITY;
 ALTER TABLE medicuria_operations.m19_treasury_transfers FORCE ROW LEVEL SECURITY;
 REVOKE ALL ON medicuria_operations.m19_treasury_transfers FROM PUBLIC;
 CREATE POLICY operations_scoped_domain ON medicuria_operations.m19_treasury_transfers FOR ALL TO medicuria_operations_runtime
  USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
  WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
 GRANT SELECT,INSERT ON medicuria_operations.m19_treasury_transfers TO medicuria_operations_runtime;
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $g$;
COMMIT;
