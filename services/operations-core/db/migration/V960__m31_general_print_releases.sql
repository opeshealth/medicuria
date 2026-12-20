-- MEDICURIA V960: general print releases (M31, drawing 0-letterhead). Any printed document of any module (lab report, slip, prescription,
-- HR letter, list) records a release before its paper is printed and receives the copy number written in the letterhead footer, plus a
-- verification code that the QR on the paper carries. The M31 governed documents keep their own releases (V040, document_print_releases);
-- this table is for everything else. A release is never edited or deleted (it is the audit of the print); an outbox row with opaque ids
-- only is written in the same transaction. Copy numbers are counted per document kind, reference and version: 1, 2, 3... with no gaps,
-- enforced by a unique key and a transaction lock. FORCE RLS: a facility only sees its own releases. The public verification reads one
-- release by its unguessable code inside the facility scope named by the QR (cell and facility ids, opaque).
BEGIN;

CREATE TABLE medicuria_operations.m31_print_releases(
 release_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 -- A fixed code of what was printed (LAB_REPORT, PRESCRIPTION, RECEIPT...). Never patient data.
 document_kind varchar(48) NOT NULL CHECK(document_kind ~ '^[A-Z][A-Z0-9_]{1,47}$'),
 -- The printed record's own id or reference in its module (opaque). Never a name.
 document_ref varchar(120) NOT NULL CHECK(document_ref ~ '^[A-Za-z0-9._:-]{1,120}$'),
 document_version bigint NOT NULL DEFAULT 1 CHECK(document_version>=1),
 document_title varchar(160) CHECK(document_title IS NULL OR (btrim(document_title)<>'' AND document_title !~ '[[:cntrl:]]')),
 copy_number integer NOT NULL CHECK(copy_number>=1),
 print_kind varchar(8) NOT NULL CHECK(print_kind IN('ORIGINAL','COPY')),
 purpose varchar(300) CHECK(purpose IS NULL OR purpose !~ '[[:cntrl:]]'),
 content_digest varchar(64) CHECK(content_digest IS NULL OR content_digest ~ '^[a-f0-9]{64}$'),
 verification_code char(32) NOT NULL CHECK(verification_code ~ '^[A-Z2-7]{32}$'),
 actor_id uuid NOT NULL,
 command_id uuid NOT NULL,
 request_hash varchar(64) NOT NULL,
 printed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((copy_number=1)=(print_kind='ORIGINAL')),
 UNIQUE(cell_id,facility_id,release_id),
 UNIQUE(cell_id,facility_id,document_kind,document_ref,document_version,copy_number),
 UNIQUE(cell_id,facility_id,actor_id,command_id),
 UNIQUE(verification_code)
);
CREATE INDEX m31_print_releases_recent ON medicuria_operations.m31_print_releases(cell_id,facility_id,printed_at DESC,release_id);
CREATE INDEX m31_print_releases_document ON medicuria_operations.m31_print_releases(cell_id,facility_id,document_kind,document_ref,document_version);

CREATE TABLE medicuria_operations.m31_print_release_outbox(
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 release_id uuid NOT NULL,
 event_type varchar(48) NOT NULL CHECK(event_type='M31_PRINT_RELEASED'),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 published_at timestamptz,
 FOREIGN KEY(cell_id,facility_id,release_id) REFERENCES medicuria_operations.m31_print_releases(cell_id,facility_id,release_id)
);
CREATE INDEX m31_print_release_outbox_pending ON medicuria_operations.m31_print_release_outbox(created_at,event_id) WHERE published_at IS NULL;

CREATE FUNCTION medicuria_operations.m31_print_release_append_only() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN RAISE EXCEPTION 'm31_print_release_append_only' USING ERRCODE='23514'; END $g$;
-- The copy number is the next one for that document, never chosen by the caller.
CREATE FUNCTION medicuria_operations.m31_print_release_number() RETURNS trigger LANGUAGE plpgsql AS $g$
DECLARE expected integer;
BEGIN
 SELECT COALESCE(max(copy_number),0)+1 INTO expected FROM medicuria_operations.m31_print_releases
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND document_kind=NEW.document_kind
   AND document_ref=NEW.document_ref AND document_version=NEW.document_version;
 IF NEW.copy_number<>expected THEN RAISE EXCEPTION 'm31_print_copy_number_invalid' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER m31_print_release_number BEFORE INSERT ON medicuria_operations.m31_print_releases
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m31_print_release_number();
CREATE TRIGGER m31_print_release_no_change BEFORE UPDATE OR DELETE ON medicuria_operations.m31_print_releases
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m31_print_release_append_only();
CREATE TRIGGER m31_print_release_no_truncate BEFORE TRUNCATE ON medicuria_operations.m31_print_releases
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m31_print_release_append_only();

DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['m31_print_releases','m31_print_release_outbox']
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
GRANT SELECT,INSERT ON medicuria_operations.m31_print_releases TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.m31_print_release_outbox TO medicuria_operations_runtime;
REVOKE ALL ON FUNCTION medicuria_operations.m31_print_release_append_only() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_operations.m31_print_release_number() FROM PUBLIC;

SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
