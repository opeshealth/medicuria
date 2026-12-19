-- M24 V1500 (additive): attachments on payroll records (drawing 11-payroll.html, ACT.r_attach). A pay record (run, adjustment, advance,
-- settlement, declaration...) is named by a fixed register code and its own id. Add-only: an attachment is never replaced or deleted;
-- a wrong file is withdrawn by a later row that names it. The audit event and the privacy-minimal outbox event (ids only) are written
-- in the same transaction by Db.audit. FORCE RLS: a facility only sees its own rows. The largest file accepted is the facility setting
-- pay_attachment_max_bytes (default 5 MiB), stamped on the row so the database check reads the value that applied. Pattern of
-- operations V1240 (admin_record_attachments).
BEGIN;
CREATE TABLE medicuria_hr.pay_record_attachments(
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
 attached_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(size_bytes<=max_bytes_setting AND octet_length(content)=size_bytes),
 CHECK(withdraws_attachment_id IS NULL OR withdraws_attachment_id<>attachment_id)
);
CREATE INDEX pay_record_attachments_record ON medicuria_hr.pay_record_attachments(cell_id,facility_id,register_code,record_ref,attached_at DESC);

CREATE FUNCTION medicuria_hr.pay_record_attachment_append_only() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN RAISE EXCEPTION 'pay_record_attachment_append_only' USING ERRCODE='23514'; END $g$;
CREATE TRIGGER pay_record_attachments_no_change BEFORE UPDATE OR DELETE ON medicuria_hr.pay_record_attachments
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.pay_record_attachment_append_only();
CREATE TRIGGER pay_record_attachments_no_truncate BEFORE TRUNCATE ON medicuria_hr.pay_record_attachments
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_hr.pay_record_attachment_append_only();
REVOKE ALL ON FUNCTION medicuria_hr.pay_record_attachment_append_only() FROM PUBLIC;

ALTER TABLE medicuria_hr.pay_record_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_hr.pay_record_attachments FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_hr.pay_record_attachments FROM PUBLIC;
CREATE POLICY hr_scoped_access ON medicuria_hr.pay_record_attachments FOR ALL TO medicuria_hr_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_hr.pay_record_attachments TO medicuria_hr_runtime;
COMMIT;
