-- M35 V008 (additive): per-facility delivery and partner settings with permanent history. No row means the deployment default.
BEGIN;
CREATE TABLE medicuria_integration.facility_settings(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 setting_key varchar(60) NOT NULL CHECK(setting_key ~ '^[a-z][a-z0-9_]{2,59}$'),
 value jsonb NOT NULL CHECK(jsonb_typeof(value) IN('number','array') AND octet_length(value::text)<=16384),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 updated_by uuid NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,setting_key)
);
CREATE TABLE medicuria_integration.facility_setting_history(
 change_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 setting_key varchar(60) NOT NULL,
 version bigint NOT NULL CHECK(version>=1),
 previous_value jsonb,
 value jsonb NOT NULL,
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 actor_id uuid NOT NULL,
 command_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,setting_key,version),
 UNIQUE(cell_id,facility_id,actor_id,command_id)
);
CREATE FUNCTION medicuria_integration.protect_facility_settings() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_TABLE_NAME='facility_setting_history' OR TG_OP IN('DELETE','TRUNCATE') THEN
  RAISE EXCEPTION 'facility setting history is permanent' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF NEW.version<>OLD.version+1 OR (NEW.cell_id,NEW.facility_id,NEW.setting_key) IS DISTINCT FROM (OLD.cell_id,OLD.facility_id,OLD.setting_key) THEN
  RAISE EXCEPTION 'facility setting version must advance by one' USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER facility_settings_protect BEFORE UPDATE OR DELETE ON medicuria_integration.facility_settings FOR EACH ROW EXECUTE FUNCTION medicuria_integration.protect_facility_settings();
CREATE TRIGGER facility_settings_no_truncate BEFORE TRUNCATE ON medicuria_integration.facility_settings FOR EACH STATEMENT EXECUTE FUNCTION medicuria_integration.protect_facility_settings();
CREATE TRIGGER facility_setting_history_protect BEFORE UPDATE OR DELETE ON medicuria_integration.facility_setting_history FOR EACH ROW EXECUTE FUNCTION medicuria_integration.protect_facility_settings();
CREATE TRIGGER facility_setting_history_no_truncate BEFORE TRUNCATE ON medicuria_integration.facility_setting_history FOR EACH STATEMENT EXECUTE FUNCTION medicuria_integration.protect_facility_settings();
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['facility_settings','facility_setting_history'] LOOP
  EXECUTE format('ALTER TABLE medicuria_integration.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_integration.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_integration.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY facility_settings_scope ON medicuria_integration.%I FOR ALL TO medicuria_integration_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $rls$;
GRANT SELECT,INSERT,UPDATE ON medicuria_integration.facility_settings TO medicuria_integration_runtime;
GRANT SELECT,INSERT ON medicuria_integration.facility_setting_history TO medicuria_integration_runtime;
REVOKE ALL ON FUNCTION medicuria_integration.protect_facility_settings() FROM PUBLIC;

-- Pick lists a hospital may extend. The service accepts only a code of the facility list; the database keeps the code format and width.
ALTER TABLE medicuria_integration.partners DROP CONSTRAINT partners_partner_type_check, ADD CONSTRAINT partners_partner_type_check CHECK(partner_type ~ '^[A-Z][A-Z0-9_]+$');
COMMIT;
