-- M31: server-digested template definitions authored in the designer (M31-S02). Each save is a new immutable row, and
-- the digests and storage reference recorded on the template come from these rows rather than from staff input.
BEGIN;
CREATE TABLE medicuria_operations.template_definitions(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 item_id uuid NOT NULL,
 definition_version bigint NOT NULL CHECK(definition_version>=1),
 definition jsonb NOT NULL CHECK(jsonb_typeof(definition)='object'),
 content_digest char(64) NOT NULL CHECK(content_digest ~ '^[0-9a-f]{64}$'),
 field_schema_digest char(64) NOT NULL CHECK(field_schema_digest ~ '^[0-9a-f]{64}$'),
 render_version varchar(64) NOT NULL CHECK(render_version ~ '^[A-Za-z0-9_.:-]{1,64}$'),
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,item_id,definition_version),
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id)
);
CREATE FUNCTION medicuria_operations.m31_template_definition_guard() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP<>'INSERT' THEN
  RAISE EXCEPTION 'm31_template_definition_immutable' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.items i WHERE i.cell_id=NEW.cell_id AND i.facility_id=NEW.facility_id
   AND i.id=NEW.item_id AND i.module_id='M31' AND i.record_type='TEMPLATE' AND i.status='DRAFT') THEN
  RAISE EXCEPTION 'm31_template_definition_requires_draft' USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER template_definition_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.template_definitions
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m31_template_definition_guard();
CREATE TRIGGER template_definition_no_truncate BEFORE TRUNCATE ON medicuria_operations.template_definitions
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m31_template_definition_guard();
ALTER TABLE medicuria_operations.template_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.template_definitions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.template_definitions FROM PUBLIC;
CREATE POLICY operations_scoped_domain ON medicuria_operations.template_definitions
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid
  AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid
  AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.template_definitions TO medicuria_operations_runtime;
COMMIT;
