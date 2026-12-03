-- Settings of one facility for signatures and print branding, edited on M31-S05. Each change is a further row: the highest version applies at once and
-- earlier ones stay readable, so a repeated print keeps the branding of its release. No row means the documented default: nobody may sign internally.
BEGIN;
CREATE TABLE medicuria_operations.m31_signing_settings(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 settings_version bigint NOT NULL CHECK(settings_version>=1),
 settings jsonb NOT NULL CHECK(jsonb_typeof(settings)='object' AND jsonb_typeof(settings->'documentRules')='array' AND jsonb_typeof(settings->'branding')='object'
  AND jsonb_typeof(settings->'nativeProvider')='boolean' AND jsonb_typeof(settings->'externalProvider')='boolean' AND octet_length(settings::text)<=65536),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,settings_version)
);
CREATE FUNCTION medicuria_operations.m31_signing_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.settings_version<>1+(SELECT COALESCE(max(s.settings_version),0) FROM medicuria_operations.m31_signing_settings s
   WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id) THEN RAISE EXCEPTION 'm31_settings_version_invalid' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.settings->'documentRules') x WHERE (x->>'countersignatures')::int NOT BETWEEN 0 AND 5 OR x->>'countersignatures' IS NULL) THEN
  RAISE EXCEPTION 'm31_settings_countersignatures_invalid' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m31_signing_settings_guard BEFORE INSERT ON medicuria_operations.m31_signing_settings FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m31_signing_settings_guard();
CREATE TRIGGER m31_signing_settings_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m31_signing_settings FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m31_forbid_mutation();
CREATE TRIGGER m31_signing_settings_no_truncate BEFORE TRUNCATE ON medicuria_operations.m31_signing_settings FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m31_forbid_mutation();
ALTER TABLE medicuria_operations.m31_signing_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.m31_signing_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.m31_signing_settings FROM PUBLIC;
CREATE POLICY operations_scoped_domain ON medicuria_operations.m31_signing_settings FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.m31_signing_settings TO medicuria_operations_runtime;
-- Countersignatures a signed document needs before its counted print: the rule of its template, else the rule without a template, else none.
CREATE FUNCTION medicuria_operations.m31_countersignatures_needed(cell uuid,facility uuid,template text) RETURNS integer LANGUAGE sql STABLE AS $f$
 SELECT COALESCE((SELECT (x->>'countersignatures')::int FROM (SELECT s.settings FROM medicuria_operations.m31_signing_settings s WHERE s.cell_id=cell AND s.facility_id=facility
   ORDER BY s.settings_version DESC LIMIT 1) l,jsonb_array_elements(l.settings->'documentRules') x WHERE x->>'templateRef'=template OR x->>'templateRef' IS NULL
  ORDER BY (x->>'templateRef' IS NULL) LIMIT 1),0)
$f$;
SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
