-- V1322 (former system records, additive): a read-only archive of what the hospital's former system held (owner request, 22 December 2026).
--  * These records are history. They are never posted into today's ledger, stock or takings, and nothing in Medicuria counts them.
--  * former_record_sets: one row for each list (key, names, group, columns, number of rows, source file, who loaded it and when).
--    A later file of the same list is a new set with the same key; the newest one is shown and the older one stays.
--  * former_record_rows: the rows of a set in their own order. fields is an array in the order of the set's columns; search_text is the same row in
--    small letters without accents; record_date is set when the list has a date.
--  * former_record_reads: who read or exported which list, with the words searched for. Written in the transaction of the read.
--  * The service may only read the sets and rows. They are written once by the loader (database administrator) and no one changes or deletes them.
-- No existing table changes. FORCE row-level security on the three tables.
BEGIN;

CREATE TABLE medicuria_operations.former_record_sets(
 set_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 set_key varchar(60) NOT NULL CHECK(set_key ~ '^[a-z][a-z0-9-]{1,59}$'),
 set_group varchar(8) NOT NULL CHECK(set_group IN('STOCK','MONEY','GENERAL')),   -- decides who may read it (ArchiveService)
 name_en varchar(120) NOT NULL CHECK(btrim(name_en)<>''), name_fr varchar(120) NOT NULL CHECK(btrim(name_fr)<>''),
 note_en varchar(500), note_fr varchar(500),
 columns jsonb NOT NULL CHECK(jsonb_typeof(columns)='array' AND jsonb_array_length(columns) BETWEEN 1 AND 40),
 row_count integer NOT NULL CHECK(row_count>=0),
 date_from date, date_to date, CHECK((date_from IS NULL)=(date_to IS NULL) AND (date_from IS NULL OR date_from<=date_to)),
 source_file varchar(200) NOT NULL CHECK(btrim(source_file)<>''),
 source_digest char(64) NOT NULL CHECK(source_digest ~ '^[0-9a-f]{64}$'),        -- the same content is never loaded twice
 loaded_by varchar(120) NOT NULL CHECK(btrim(loaded_by)<>''), loaded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((note_en IS NULL)=(note_fr IS NULL)),
 UNIQUE(cell_id,facility_id,set_id),
 UNIQUE(cell_id,facility_id,set_key,source_digest)
);

CREATE TABLE medicuria_operations.former_record_rows(
 set_id uuid NOT NULL, row_no integer NOT NULL CHECK(row_no>=1),
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 record_date date,
 fields jsonb NOT NULL CHECK(jsonb_typeof(fields)='array'),
 search_text text NOT NULL,
 PRIMARY KEY(cell_id,facility_id,set_id,row_no),
 FOREIGN KEY(cell_id,facility_id,set_id) REFERENCES medicuria_operations.former_record_sets(cell_id,facility_id,set_id)
);
-- The page as it opens: the newest records of one list first.
CREATE INDEX former_record_rows_newest ON medicuria_operations.former_record_rows(set_id,record_date DESC NULLS LAST,row_no DESC);

CREATE TABLE medicuria_operations.former_record_reads(
 read_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 set_id uuid NOT NULL, actor_id uuid NOT NULL,
 purpose varchar(6) NOT NULL CHECK(purpose IN('VIEW','PRINT','EXPORT')),
 words varchar(80), date_from date, date_to date,
 page_no integer NOT NULL CHECK(page_no>=0), rows_given integer NOT NULL CHECK(rows_given>=0),
 read_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,set_id) REFERENCES medicuria_operations.former_record_sets(cell_id,facility_id,set_id)
);
-- Who read a list, newest first; it also serves the foreign key.
CREATE INDEX former_record_reads_of_set ON medicuria_operations.former_record_reads(cell_id,facility_id,set_id,read_at DESC);

CREATE FUNCTION medicuria_operations.former_records_unchangeable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
 RAISE EXCEPTION 'former_records_unchangeable' USING ERRCODE='23514';
END $$;
REVOKE ALL ON FUNCTION medicuria_operations.former_records_unchangeable() FROM PUBLIC;

DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['former_record_sets','former_record_rows','former_record_reads'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format('CREATE POLICY operations_scoped_read ON medicuria_operations.%I FOR SELECT TO medicuria_operations_runtime '
   ||'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',t);
  EXECUTE format('GRANT SELECT ON medicuria_operations.%I TO medicuria_operations_runtime',t);
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON medicuria_operations.%I FOR EACH ROW EXECUTE FUNCTION medicuria_operations.former_records_unchangeable()',t||'_fixed',t);
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON medicuria_operations.%I FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.former_records_unchangeable()',t||'_no_truncate',t);
 END LOOP;
END $$;
-- The one thing the service writes: that somebody read a list.
CREATE POLICY operations_scoped_insert ON medicuria_operations.former_record_reads FOR INSERT TO medicuria_operations_runtime
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT INSERT ON medicuria_operations.former_record_reads TO medicuria_operations_runtime;

-- The cell write fence (V159) covers the new tables as every other table.
DO $g$
BEGIN
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $g$;

COMMIT;
