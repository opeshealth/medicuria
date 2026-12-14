-- M19 V514: locked ledger months and journal reversals (billing faults 5 to 8, journal / balance / trial-balance correctness).
-- A locked month (YYYY-MM) refuses manual journals, reversals and treasury transfers dated in it; the lock row is append-only
-- in effect (created once, never edited or deleted). Reversing a journal posts a mirror journal (JOURNAL_REVERSAL, lineage in
-- reverses_journal_id); the original entry never changes and a reversal can neither be reversed nor reversed twice.
BEGIN;
DO $k$
DECLARE def text; vals text[];
BEGIN
 SELECT pg_get_constraintdef(oid) INTO def FROM pg_constraint
  WHERE conrelid='medicuria_operations.m19_journals'::regclass AND conname='m19_journals_kind_check';
 SELECT array_agg(DISTINCT v ORDER BY v) INTO vals FROM (
  SELECT r.m[1] AS v FROM regexp_matches(def,'''([A-Z_]+)''','g') AS r(m)
  UNION SELECT unnest(string_to_array(substring(def from '\{([A-Z_,]*)\}'),',')) WHERE def LIKE '{%}'
  UNION SELECT 'JOURNAL_REVERSAL') s WHERE v IS NOT NULL AND v<>'';
 IF NOT ('PAYMENT'=ANY(vals) AND 'MANUAL_JOURNAL'=ANY(vals)) THEN RAISE EXCEPTION 'm19_journal_kinds_lost'; END IF;
 ALTER TABLE medicuria_operations.m19_journals DROP CONSTRAINT m19_journals_kind_check;
 EXECUTE format('ALTER TABLE medicuria_operations.m19_journals ADD CONSTRAINT m19_journals_kind_check CHECK(kind::text = ANY(%L::text[]))',vals);
END $k$;

CREATE TABLE medicuria_operations.m19_ledger_periods(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 period varchar(7) NOT NULL CHECK(period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
 note varchar(240),
 locked_by uuid NOT NULL,
 locked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,period)
);
CREATE FUNCTION medicuria_operations.m19_ledger_period_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 RAISE EXCEPTION 'm19_ledger_period_locked_forever' USING ERRCODE='integrity_constraint_violation';
END $f$;
CREATE TRIGGER m19_ledger_period_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m19_ledger_periods
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_ledger_period_guard();

DO $g$
BEGIN
 ALTER TABLE medicuria_operations.m19_ledger_periods ENABLE ROW LEVEL SECURITY;
 ALTER TABLE medicuria_operations.m19_ledger_periods FORCE ROW LEVEL SECURITY;
 REVOKE ALL ON medicuria_operations.m19_ledger_periods FROM PUBLIC;
 CREATE POLICY operations_scoped_domain ON medicuria_operations.m19_ledger_periods FOR ALL TO medicuria_operations_runtime
  USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
  WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
 GRANT SELECT,INSERT ON medicuria_operations.m19_ledger_periods TO medicuria_operations_runtime;
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $g$;
COMMIT;
