-- MEDICURIA V1140: one document store for images and attachments (owner decision 19 December 2026).
-- The file itself is kept on the hospital's backup server or backup drive (MEDICURIA_DOCUMENT_STORE_ROOT, chosen at installation),
-- at a path made from its SHA-256. This table keeps only metadata. Contract: contracts/openapi/medicuria-operations-document-store-v1.yaml.
-- Append-only: nothing is updated or deleted; a retraction is a new row naming the retracted document. Every row writes an audit row and
-- an outbox row (opaque ids only) in the same transaction. The owner list mirrors DocumentStore.OWNERS (the one list; blood-register = drawing 16 registers, ward-record = ward and maternity record). FORCE RLS: a facility only sees its own rows.
-- The size limit and the accepted media types (facility settings M31 document_store_max_bytes and document_store_media_types) are stamped
-- on the row, so the database check reads the value that applied when the file was stored.
BEGIN;

CREATE TABLE medicuria_operations.stored_documents(
 document_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 owner_module varchar(32) NOT NULL CHECK(owner_module IN('portal-message','ed-case','incident','imaging-study','blood-register','ward-record')),
 subject_ref varchar(120) NOT NULL CHECK(subject_ref ~ '^[A-Za-z0-9._:|-]{1,120}$'),
 file_name varchar(200) CHECK(btrim(file_name)<>'' AND file_name !~ '[[:cntrl:]/\\]'),
 media_type varchar(100) CHECK(media_type ~ '^[a-z0-9.+-]+/[a-z0-9.+-]+$'),
 size_bytes bigint CHECK(size_bytes>=1),
 max_bytes_setting bigint NOT NULL CHECK(max_bytes_setting>=1),
 media_types_setting text[] NOT NULL CHECK(cardinality(media_types_setting)>=1),
 sha256 char(64) CHECK(sha256 ~ '^[a-f0-9]{64}$'),
 retracts_document_id uuid,
 note varchar(300) CHECK(note IS NULL OR note !~ '[[:cntrl:]]'),
 uploaded_by uuid NOT NULL,
 uploaded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 command_id uuid NOT NULL,
 request_hash char(64) NOT NULL CHECK(request_hash ~ '^[a-f0-9]{64}$'),
 CHECK(size_bytes<=max_bytes_setting),
 CHECK(media_type = ANY(media_types_setting)),
 -- A row is a stored file, or a retraction with no file (metadata only) that names the retracted document and says why.
 CHECK((file_name IS NOT NULL AND media_type IS NOT NULL AND size_bytes IS NOT NULL AND sha256 IS NOT NULL)
  OR (file_name IS NULL AND media_type IS NULL AND size_bytes IS NULL AND sha256 IS NULL AND retracts_document_id IS NOT NULL AND note IS NOT NULL AND length(btrim(note))>=5)),
 CHECK(retracts_document_id IS NULL OR retracts_document_id<>document_id),
 UNIQUE(cell_id,facility_id,document_id),
 UNIQUE(cell_id,facility_id,uploaded_by,command_id),
 FOREIGN KEY(cell_id,facility_id,retracts_document_id) REFERENCES medicuria_operations.stored_documents(cell_id,facility_id,document_id)
);
CREATE INDEX stored_documents_subject ON medicuria_operations.stored_documents(cell_id,facility_id,owner_module,subject_ref,uploaded_at DESC);

CREATE TABLE medicuria_operations.stored_document_audit(
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 document_id uuid NOT NULL,
 action varchar(24) NOT NULL CHECK(action IN('DOCUMENT_STORED','DOCUMENT_RETRACTED')),
 owner_module varchar(32) NOT NULL,
 actor_id uuid NOT NULL,
 command_id uuid NOT NULL,
 sha256 char(64) CHECK(sha256 ~ '^[a-f0-9]{64}$'),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,document_id) REFERENCES medicuria_operations.stored_documents(cell_id,facility_id,document_id)
);
CREATE INDEX stored_document_audit_document ON medicuria_operations.stored_document_audit(cell_id,facility_id,document_id,occurred_at DESC);

CREATE TABLE medicuria_operations.stored_document_outbox(
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 subject_id uuid NOT NULL,
 event_type varchar(32) NOT NULL CHECK(event_type IN('DOCUMENT_STORED','DOCUMENT_RETRACTED')),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 published_at timestamptz
);
CREATE INDEX stored_document_outbox_pending ON medicuria_operations.stored_document_outbox(created_at,event_id) WHERE published_at IS NULL;

CREATE FUNCTION medicuria_operations.stored_document_append_only() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN RAISE EXCEPTION 'stored_document_append_only' USING ERRCODE='23514'; END $g$;
CREATE TRIGGER stored_documents_no_change BEFORE UPDATE OR DELETE ON medicuria_operations.stored_documents
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stored_document_append_only();
CREATE TRIGGER stored_documents_no_truncate BEFORE TRUNCATE ON medicuria_operations.stored_documents
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.stored_document_append_only();
CREATE TRIGGER stored_document_audit_no_change BEFORE UPDATE OR DELETE ON medicuria_operations.stored_document_audit
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stored_document_append_only();
CREATE TRIGGER stored_document_audit_no_truncate BEFORE TRUNCATE ON medicuria_operations.stored_document_audit
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.stored_document_append_only();

DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['stored_documents','stored_document_audit','stored_document_outbox']
 LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format(
   'CREATE POLICY operations_scoped_access ON medicuria_operations.%I ' ||
   'FOR ALL TO medicuria_operations_runtime ' ||
   'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid ' ||
   'AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) ' ||
   'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid ' ||
   'AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $rls$;
GRANT SELECT,INSERT ON medicuria_operations.stored_documents TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.stored_document_audit TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.stored_document_outbox TO medicuria_operations_runtime;
REVOKE ALL ON FUNCTION medicuria_operations.stored_document_append_only() FROM PUBLIC;

DO $fence$ BEGIN
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $fence$;
COMMIT;
