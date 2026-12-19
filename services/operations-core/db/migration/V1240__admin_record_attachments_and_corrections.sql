-- MEDICURIA V1240: attachments and corrections on any administration record page (drawing 15, Administration and IT).
-- Every record page of drawing 15 (staff account, role, privilege, location, service, template...) has an Attachments card, an
-- Attach button, a "Correct details" button and a History that is added to, never edited. A record is named by a fixed register code
-- (the drawn page, e.g. "accounts") and its own opaque id in its module. Both tables are append-only: a correction is a new row that
-- states the corrected values and a reason; an attachment is never replaced or deleted (a wrong file is withdrawn by a later row).
-- An outbox row with opaque ids only is written in the same transaction as each row. FORCE RLS: a facility only sees its own rows.
-- The largest file accepted is the facility setting admin.attachments.max_bytes (default 5 MiB), stamped on the row so the database
-- check reads the value that applied when the file was attached.
BEGIN;

CREATE TABLE medicuria_operations.admin_record_attachments(
 attachment_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 register_code varchar(48) NOT NULL CHECK(register_code ~ '^[a-z][a-z0-9-]{1,47}$'),
 record_ref varchar(120) NOT NULL CHECK(record_ref ~ '^[A-Za-z0-9._:|-]{1,120}$'),
 file_name varchar(200) NOT NULL CHECK(btrim(file_name)<>'' AND file_name !~ '[[:cntrl:]/\\]'),
 content_type varchar(100) NOT NULL CHECK(content_type ~ '^[a-z0-9.+-]+/[a-z0-9.+-]+$'),
 size_bytes integer NOT NULL CHECK(size_bytes>=1),
 max_bytes_setting integer NOT NULL CHECK(max_bytes_setting>=1),
 content_sha256 char(64) NOT NULL CHECK(content_sha256 ~ '^[a-f0-9]{64}$'),
 content bytea NOT NULL,
 withdraws_attachment_id uuid,
 note varchar(300) CHECK(note IS NULL OR note !~ '[[:cntrl:]]'),
 actor_id uuid NOT NULL,
 command_id uuid NOT NULL,
 request_hash char(64) NOT NULL,
 attached_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(size_bytes<=max_bytes_setting AND octet_length(content)=size_bytes),
 UNIQUE(cell_id,facility_id,attachment_id),
 UNIQUE(cell_id,facility_id,actor_id,command_id)
);
CREATE INDEX admin_record_attachments_record ON medicuria_operations.admin_record_attachments(cell_id,facility_id,register_code,record_ref,attached_at DESC);

CREATE TABLE medicuria_operations.admin_record_corrections(
 correction_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 register_code varchar(48) NOT NULL CHECK(register_code ~ '^[a-z][a-z0-9-]{1,47}$'),
 record_ref varchar(120) NOT NULL CHECK(record_ref ~ '^[A-Za-z0-9._:|-]{1,120}$'),
 -- The corrected values as the drawn form shows them (field code -> text). Never more than 40 fields.
 corrected jsonb NOT NULL CHECK(jsonb_typeof(corrected)='object'),
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>=5 AND reason !~ '[[:cntrl:]]'),
 actor_id uuid NOT NULL,
 command_id uuid NOT NULL,
 request_hash char(64) NOT NULL,
 corrected_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,correction_id),
 UNIQUE(cell_id,facility_id,actor_id,command_id)
);
CREATE INDEX admin_record_corrections_record ON medicuria_operations.admin_record_corrections(cell_id,facility_id,register_code,record_ref,corrected_at DESC);

CREATE TABLE medicuria_operations.admin_record_outbox(
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 subject_id uuid NOT NULL,
 event_type varchar(48) NOT NULL CHECK(event_type IN('ADMIN_RECORD_ATTACHED','ADMIN_RECORD_CORRECTED')),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 published_at timestamptz
);
CREATE INDEX admin_record_outbox_pending ON medicuria_operations.admin_record_outbox(created_at,event_id) WHERE published_at IS NULL;

CREATE FUNCTION medicuria_operations.admin_record_append_only() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN RAISE EXCEPTION 'admin_record_append_only' USING ERRCODE='23514'; END $g$;
CREATE TRIGGER admin_record_attachments_no_change BEFORE UPDATE OR DELETE ON medicuria_operations.admin_record_attachments
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.admin_record_append_only();
CREATE TRIGGER admin_record_attachments_no_truncate BEFORE TRUNCATE ON medicuria_operations.admin_record_attachments
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.admin_record_append_only();
CREATE TRIGGER admin_record_corrections_no_change BEFORE UPDATE OR DELETE ON medicuria_operations.admin_record_corrections
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.admin_record_append_only();
CREATE TRIGGER admin_record_corrections_no_truncate BEFORE TRUNCATE ON medicuria_operations.admin_record_corrections
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.admin_record_append_only();

DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['admin_record_attachments','admin_record_corrections','admin_record_outbox']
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
GRANT SELECT,INSERT ON medicuria_operations.admin_record_attachments TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.admin_record_corrections TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.admin_record_outbox TO medicuria_operations_runtime;
REVOKE ALL ON FUNCTION medicuria_operations.admin_record_append_only() FROM PUBLIC;

SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
