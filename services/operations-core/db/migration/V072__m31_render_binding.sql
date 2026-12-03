-- M31 round 2: render-version / field-schema binding. A document version records the render version and the
-- field-schema digest it was produced with (taken from the frozen published template); every print event
-- records the same pair and the DB rejects a print whose pair differs from the version printed. Additive columns.
BEGIN;
ALTER TABLE medicuria_operations.document_versions
 ADD COLUMN render_version varchar(64) CHECK(render_version IS NULL OR render_version ~ '^[A-Za-z0-9_.:-]{1,64}$'),
 ADD COLUMN field_schema_digest char(64) CHECK(field_schema_digest IS NULL OR field_schema_digest ~ '^[0-9a-f]{64}$');
ALTER TABLE medicuria_operations.document_print_events
 ADD COLUMN render_version varchar(64) CHECK(render_version IS NULL OR render_version ~ '^[A-Za-z0-9_.:-]{1,64}$'),
 ADD COLUMN field_schema_digest char(64) CHECK(field_schema_digest IS NULL OR field_schema_digest ~ '^[0-9a-f]{64}$');

-- New versions must carry the binding; an amendment/re-signature cannot change it within a lineage.
CREATE FUNCTION medicuria_operations.m31_check_render_binding() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE prev medicuria_operations.document_versions%ROWTYPE;
BEGIN
 IF NEW.render_version IS NULL OR NEW.field_schema_digest IS NULL THEN
  RAISE EXCEPTION 'm31_render_binding_required'; END IF;
 SELECT * INTO prev FROM medicuria_operations.document_versions
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND item_id=NEW.item_id
  ORDER BY document_version DESC LIMIT 1;
 IF FOUND AND prev.render_version IS NOT NULL
    AND (prev.render_version<>NEW.render_version OR prev.field_schema_digest<>NEW.field_schema_digest) THEN
  RAISE EXCEPTION 'm31_render_binding_changed_within_lineage'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER document_versions_render_binding BEFORE INSERT ON medicuria_operations.document_versions
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m31_check_render_binding();

CREATE FUNCTION medicuria_operations.m31_check_print_binding() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE v medicuria_operations.document_versions%ROWTYPE;
BEGIN
 SELECT * INTO v FROM medicuria_operations.document_versions
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND item_id=NEW.item_id
  AND document_version=NEW.document_version;
 IF NOT FOUND OR v.render_version IS NULL OR NEW.render_version IS NULL
    OR v.render_version<>NEW.render_version OR v.field_schema_digest<>NEW.field_schema_digest THEN
  RAISE EXCEPTION 'm31_print_render_binding_mismatch'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER document_print_events_binding BEFORE INSERT ON medicuria_operations.document_print_events
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m31_check_print_binding();

-- Approving a template requires its render version and field-schema digest (frozen from then on by V070).
CREATE FUNCTION medicuria_operations.m31_template_render_fields() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.fields->>'renderVersion' IS NULL OR NEW.fields->>'renderVersion' !~ '^[A-Za-z0-9_.:-]{1,64}$'
    OR NEW.fields->>'fieldSchemaDigest' IS NULL OR NEW.fields->>'fieldSchemaDigest' !~ '^[0-9a-f]{64}$' THEN
  RAISE EXCEPTION 'm31_template_render_binding_required' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m31_template_render_fields BEFORE UPDATE ON medicuria_operations.items
 FOR EACH ROW WHEN (OLD.module_id='M31' AND OLD.record_type='TEMPLATE' AND OLD.status='DRAFT' AND NEW.status='APPROVED')
 EXECUTE FUNCTION medicuria_operations.m31_template_render_fields();
COMMIT;
