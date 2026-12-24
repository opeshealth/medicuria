-- MEDICURIA V1392: who opened a stored file (M31) and who opened a bill (M19).
-- Opening one is reading a part of a patient's record, and nothing was written down. The service adds one row in the transaction of the read;
-- without the row nothing is shown. The audit relay carries the rows to the activity log (sources m31.document-reads and m19.bill-reads).
-- patient_ref is empty when the service does not know whose record it is. No file name, amount or other content is copied here.
-- New tables only: the service version before this one runs on unchanged.
BEGIN;
CREATE TABLE medicuria_operations.stored_document_reads(
 read_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 document_id uuid NOT NULL,
 owner_module varchar(32) NOT NULL,
 patient_ref uuid,
 actor_id uuid NOT NULL,
 read_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,document_id) REFERENCES medicuria_operations.stored_documents(cell_id,facility_id,document_id)
);
CREATE INDEX stored_document_reads_time ON medicuria_operations.stored_document_reads(cell_id,facility_id,read_at,read_id);

CREATE TABLE medicuria_operations.m19_bill_reads(
 read_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 opened varchar(16) NOT NULL CHECK(opened IN('INVOICE','ACCOUNT','PRINTED_COPY')),
 record_id uuid NOT NULL,
 patient_ref uuid,
 actor_id uuid NOT NULL,
 read_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX m19_bill_reads_time ON medicuria_operations.m19_bill_reads(cell_id,facility_id,read_at,read_id);

CREATE FUNCTION medicuria_operations.record_reads_unchangeable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $f$
BEGIN
 RAISE EXCEPTION 'record_reads_unchangeable' USING ERRCODE='23514';
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.record_reads_unchangeable() FROM PUBLIC;

DO $rls$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['stored_document_reads','m19_bill_reads'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',t);
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON medicuria_operations.%I FOR EACH ROW EXECUTE FUNCTION medicuria_operations.record_reads_unchangeable()',t||'_fixed',t);
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON medicuria_operations.%I FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.record_reads_unchangeable()',t||'_no_truncate',t);
  -- The service only adds rows, and cannot read them back.
  EXECUTE format('CREATE POLICY operations_scoped_insert ON medicuria_operations.%I FOR INSERT TO medicuria_operations_runtime '||
   'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',t);
  EXECUTE format('GRANT INSERT ON medicuria_operations.%I TO medicuria_operations_runtime',t);
 END LOOP;
END $rls$;

-- The cell write fence (V159) covers the new tables as every other table.
DO $g$ BEGIN
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $g$;
COMMIT;
