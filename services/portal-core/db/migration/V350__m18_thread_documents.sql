-- MEDICURIA M18 V350: files a patient (or proxy) attaches to their own message thread. The file itself is kept in the one document store
-- (operations-core V1140, owner portal-message, on the hospital backup server or drive); this row only links the stored document to the
-- thread and the account that sent it, so the portal serves a file only to the thread's own subject. Add-only, FORCE RLS; the portal event
-- (outbox) is written in the same transaction as the row.
BEGIN;
CREATE TABLE medicuria_portal.thread_documents(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 thread_id uuid NOT NULL,
 subject_ref uuid NOT NULL,
 document_id uuid NOT NULL,
 sent_by uuid NOT NULL,
 command_id uuid NOT NULL,
 sha256 char(64) NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,document_id),
 UNIQUE(cell_id,facility_id,sent_by,command_id));
CREATE INDEX m18_thread_documents_thread ON medicuria_portal.thread_documents(cell_id,facility_id,thread_id,created_at DESC);
CREATE FUNCTION medicuria_portal.thread_documents_add_only() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'portal_thread_documents_add_only' USING ERRCODE='23514'; END $f$;
CREATE TRIGGER m18_thread_documents_no_change BEFORE UPDATE OR DELETE ON medicuria_portal.thread_documents
 FOR EACH ROW EXECUTE FUNCTION medicuria_portal.thread_documents_add_only();
CREATE TRIGGER m18_thread_documents_no_truncate BEFORE TRUNCATE ON medicuria_portal.thread_documents
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_portal.thread_documents_add_only();
ALTER TABLE medicuria_portal.thread_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_portal.thread_documents FORCE ROW LEVEL SECURITY;
CREATE POLICY cell_facility_boundary ON medicuria_portal.thread_documents TO medicuria_portal_runtime USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT ON medicuria_portal.thread_documents TO medicuria_portal_runtime;
REVOKE ALL ON FUNCTION medicuria_portal.thread_documents_add_only() FROM PUBLIC;
COMMIT;
