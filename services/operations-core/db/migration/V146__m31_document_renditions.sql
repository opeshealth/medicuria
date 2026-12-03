-- M31-S04/S06: the stored rendition of a document and its controlled print releases. Until now a document row carried only a
-- digest and a storage reference typed by staff: no document bytes existed anywhere, so nothing signed could be printed.
-- A rendition is the exact HTML whose SHA-256 is the digest that gets signed. A release ties one print event (V040) to the
-- rendition it handed out. Both are append-only. Additive: no existing row or table is changed.
BEGIN;
CREATE TABLE medicuria_operations.document_renditions(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 item_id uuid NOT NULL,
 item_version bigint NOT NULL CHECK(item_version>=2),
 template_ref uuid NOT NULL,
 template_definition_version bigint NOT NULL,
 language varchar(2) NOT NULL CHECK(language IN('en','fr')),
 render_version varchar(64) NOT NULL CHECK(render_version ~ '^[A-Za-z0-9_.:-]{1,64}$'),
 field_schema_digest char(64) NOT NULL CHECK(field_schema_digest ~ '^[0-9a-f]{64}$'),
 field_values jsonb NOT NULL CHECK(jsonb_typeof(field_values)='object'),
 body_html text NOT NULL CHECK(octet_length(body_html) BETWEEN 1 AND 524288),
 content_digest char(64) NOT NULL CHECK(content_digest ~ '^[0-9a-f]{64}$'),
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,item_id,item_version),
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,template_ref,template_definition_version)
  REFERENCES medicuria_operations.template_definitions(cell_id,facility_id,item_id,definition_version)
);
CREATE FUNCTION medicuria_operations.m31_rendition_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.content_digest IS DISTINCT FROM encode(sha256(convert_to(NEW.body_html,'UTF8')),'hex') THEN
  RAISE EXCEPTION 'm31_rendition_digest_mismatch' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.items i WHERE i.cell_id=NEW.cell_id AND i.facility_id=NEW.facility_id
   AND i.id=NEW.item_id AND i.module_id='M31' AND i.record_type='DOCUMENT' AND i.status IN('DOCUMENT_DRAFT','DOCUMENT_SIGNED')) THEN
  RAISE EXCEPTION 'm31_rendition_requires_open_document' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER document_renditions_guard BEFORE INSERT ON medicuria_operations.document_renditions
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m31_rendition_guard();

CREATE TABLE medicuria_operations.document_print_releases(
 print_id uuid PRIMARY KEY REFERENCES medicuria_operations.document_print_events(print_id),
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 item_id uuid NOT NULL,
 document_version bigint NOT NULL,
 rendition_version bigint NOT NULL,
 content_digest char(64) NOT NULL,
 print_kind varchar(8) NOT NULL CHECK(print_kind IN('ORIGINAL','COPY','REPRINT')),
 copy_number bigint NOT NULL CHECK(copy_number>=1),
 actor_id uuid NOT NULL,
 command_id uuid NOT NULL,
 request_hash char(64) NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 released_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CONSTRAINT document_print_release_first_is_original CHECK((print_kind='ORIGINAL')=(copy_number=1)),
 UNIQUE(cell_id,facility_id,item_id,document_version,copy_number),
 UNIQUE(cell_id,facility_id,actor_id,command_id),
 FOREIGN KEY(cell_id,facility_id,item_id,rendition_version)
  REFERENCES medicuria_operations.document_renditions(cell_id,facility_id,item_id,item_version)
);
-- The release must hand out the rendition of the version its print event names, and that version must be the current signed one.
CREATE FUNCTION medicuria_operations.m31_print_release_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.document_print_events e
   JOIN medicuria_operations.document_versions v ON v.cell_id=e.cell_id AND v.facility_id=e.facility_id
    AND v.item_id=e.item_id AND v.document_version=e.document_version
   JOIN medicuria_operations.document_renditions r ON r.cell_id=e.cell_id AND r.facility_id=e.facility_id
    AND r.item_id=e.item_id AND r.item_version=NEW.rendition_version
   WHERE e.print_id=NEW.print_id AND e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.item_id=NEW.item_id
    AND e.document_version=NEW.document_version AND e.actor_id=NEW.actor_id
    AND e.content_digest=NEW.content_digest AND v.content_digest=NEW.content_digest AND r.content_digest=NEW.content_digest
    AND r.language=v.language AND r.render_version=v.render_version AND r.field_schema_digest=v.field_schema_digest
    AND v.disposition IN('SIGNED','RESIGNED')
    AND NOT EXISTS(SELECT 1 FROM medicuria_operations.document_versions later WHERE later.cell_id=v.cell_id
     AND later.facility_id=v.facility_id AND later.item_id=v.item_id AND later.document_version>v.document_version)) THEN
  RAISE EXCEPTION 'm31_print_release_mismatch' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER document_print_releases_guard BEFORE INSERT ON medicuria_operations.document_print_releases
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m31_print_release_guard();

DO $t$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['document_renditions','document_print_releases'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON medicuria_operations.%I FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m31_forbid_mutation()',rel||'_append_only',rel);
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON medicuria_operations.%I FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m31_forbid_mutation()',rel||'_no_truncate',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY operations_scoped_domain ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
  EXECUTE format('GRANT SELECT,INSERT ON medicuria_operations.%I TO medicuria_operations_runtime',rel);
 END LOOP;
END $t$;
COMMIT;
