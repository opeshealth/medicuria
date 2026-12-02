-- M31 documents: template snapshot, lineage integrity, immutability and print audit. Additive.
BEGIN;
ALTER TABLE medicuria_operations.document_versions
 ADD COLUMN template_ref uuid,
 ADD COLUMN template_schema_version varchar(160),
 ADD COLUMN template_content_digest char(64) CHECK(template_content_digest IS NULL OR template_content_digest ~ '^[0-9a-f]{64}$'),
 ADD COLUMN language varchar(2) CHECK(language IS NULL OR language IN('en','fr')),
 ADD COLUMN retention_code varchar(160);
-- NOT VALID: legacy rows are not rewritten; every new row must satisfy the shape.
ALTER TABLE medicuria_operations.document_versions
 ADD CONSTRAINT document_disposition_shape CHECK(
  (disposition IN('SIGNED','RESIGNED') AND signature_ref IS NOT NULL AND previous_ref IS NULL)
  OR (disposition='AMENDMENT' AND signature_ref IS NULL AND previous_ref IS NOT NULL)) NOT VALID;

CREATE FUNCTION medicuria_operations.m31_forbid_mutation() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 RAISE EXCEPTION 'm31_append_only_record' USING ERRCODE='integrity_constraint_violation';
END $f$;
CREATE TRIGGER document_versions_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.document_versions
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m31_forbid_mutation();
CREATE TRIGGER document_versions_no_truncate BEFORE TRUNCATE ON medicuria_operations.document_versions
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m31_forbid_mutation();

CREATE FUNCTION medicuria_operations.m31_check_lineage() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE prev medicuria_operations.document_versions%ROWTYPE;
BEGIN
 SELECT * INTO prev FROM medicuria_operations.document_versions
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND item_id=NEW.item_id
  ORDER BY document_version DESC LIMIT 1;
 IF NOT FOUND THEN
  IF NEW.disposition<>'SIGNED' THEN RAISE EXCEPTION 'm31_lineage_must_start_signed'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.document_version<=prev.document_version THEN RAISE EXCEPTION 'm31_lineage_version_not_increasing'; END IF;
 IF NEW.disposition='SIGNED' THEN RAISE EXCEPTION 'm31_lineage_already_signed'; END IF;
 IF NEW.disposition='AMENDMENT' THEN
  IF prev.disposition NOT IN('SIGNED','RESIGNED') THEN RAISE EXCEPTION 'm31_lineage_amend_requires_signed_base'; END IF;
  IF NEW.content_digest=prev.content_digest THEN RAISE EXCEPTION 'm31_amendment_must_change_content'; END IF;
 ELSE
  IF prev.disposition<>'AMENDMENT' THEN RAISE EXCEPTION 'm31_lineage_resign_requires_amendment'; END IF;
  IF NEW.content_digest<>prev.content_digest THEN RAISE EXCEPTION 'm31_resign_must_cover_amended_content'; END IF;
  IF EXISTS(SELECT 1 FROM medicuria_operations.document_versions d
   WHERE d.cell_id=NEW.cell_id AND d.facility_id=NEW.facility_id AND d.item_id=NEW.item_id
   AND d.signature_ref=NEW.signature_ref) THEN RAISE EXCEPTION 'm31_signature_reused'; END IF;
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER document_versions_lineage BEFORE INSERT ON medicuria_operations.document_versions
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m31_check_lineage();

CREATE TABLE medicuria_operations.document_print_events(
 print_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,item_id uuid NOT NULL,
 document_version bigint NOT NULL,
 content_digest char(64) NOT NULL CHECK(content_digest ~ '^[0-9a-f]{64}$'),
 language varchar(2) NOT NULL CHECK(language IN('en','fr')),
 purpose varchar(2048) NOT NULL CHECK(length(btrim(purpose))>0),
 print_sequence bigint NOT NULL CHECK(print_sequence>=1),
 actor_id uuid NOT NULL,
 printed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,item_id,document_version)
  REFERENCES medicuria_operations.document_versions(cell_id,facility_id,item_id,document_version),
 UNIQUE(cell_id,facility_id,item_id,print_sequence)
);
CREATE TRIGGER document_print_events_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.document_print_events
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m31_forbid_mutation();
CREATE TRIGGER document_print_events_no_truncate BEFORE TRUNCATE ON medicuria_operations.document_print_events
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m31_forbid_mutation();
ALTER TABLE medicuria_operations.document_print_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.document_print_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.document_print_events FROM PUBLIC;
CREATE POLICY operations_scoped_domain ON medicuria_operations.document_print_events
 FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid
  AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid
  AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.document_print_events TO medicuria_operations_runtime;
COMMIT;
