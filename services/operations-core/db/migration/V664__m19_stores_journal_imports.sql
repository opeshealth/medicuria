-- M19 V664: the finance side of the stores journal. M22 posts a month's stores journal once and hands it off through the operations
-- outbox (event STORES_JOURNAL_POSTED, V661). M19 reads that event and writes one balanced ledger journal of kind STORES_JOURNAL per
-- posting (source STORES_JOURNAL / posting id: the ledger's own uniqueness makes a second import impossible) and one import row naming
-- the outbox event. The account numbers come from the M22 settings; an account that is not an ACTIVE ledger account of the hospital is
-- never invented: the event waits (not imported) until finance activates the account. Import rows are append-only.
BEGIN;
DO $k$
DECLARE def text; vals text[];
BEGIN
 SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
  WHERE conrelid='medicuria_operations.m19_journals'::regclass AND conname='m19_journals_kind_check';
 SELECT array_agg(DISTINCT v ORDER BY v) INTO vals FROM (
  SELECT r.m[1] AS v FROM regexp_matches(def,'''([A-Z_]+)''','g') AS r(m)
  UNION SELECT unnest(string_to_array(substring(def from '\{([A-Z_,]*)\}'),','))
  UNION SELECT 'STORES_JOURNAL') s WHERE v IS NOT NULL AND v<>'';
 IF NOT ('PAYMENT'=ANY(vals) AND 'MANUAL_JOURNAL'=ANY(vals) AND 'TREASURY_TRANSFER'=ANY(vals)) THEN RAISE EXCEPTION 'm19_journal_kinds_lost'; END IF;
 ALTER TABLE medicuria_operations.m19_journals DROP CONSTRAINT m19_journals_kind_check;
 EXECUTE format('ALTER TABLE medicuria_operations.m19_journals ADD CONSTRAINT m19_journals_kind_check CHECK(kind::text = ANY(%L::text[]))',vals);
END $k$;

CREATE TABLE medicuria_operations.m19_stores_journal_imports(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 outbox_event_id uuid NOT NULL,
 posting_id uuid NOT NULL,
 period_month date NOT NULL,
 currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 total_minor bigint NOT NULL CHECK(total_minor>0),
 journal_id uuid NOT NULL,
 imported_by uuid NOT NULL,
 imported_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,outbox_event_id),
 UNIQUE(cell_id,facility_id,posting_id)
);
CREATE FUNCTION medicuria_operations.m19_stores_journal_imports_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'm19_stores_journal_import_append_only' USING ERRCODE='42501'; END $$;
CREATE TRIGGER m19_stores_journal_imports_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m19_stores_journal_imports
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_stores_journal_imports_append_only();

ALTER TABLE medicuria_operations.m19_stores_journal_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.m19_stores_journal_imports FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.m19_stores_journal_imports FROM PUBLIC;
CREATE POLICY operations_scoped_domain ON medicuria_operations.m19_stores_journal_imports FOR ALL TO medicuria_operations_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.m19_stores_journal_imports TO medicuria_operations_runtime;

SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
