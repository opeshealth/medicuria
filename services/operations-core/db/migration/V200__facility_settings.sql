-- MEDICURIA V200 (M21, M22, M23, M25, M27, additive): per-facility settings with permanent history. No row means the shipped default.
BEGIN;
CREATE TABLE medicuria_operations.facility_settings(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 module_id varchar(3) NOT NULL CHECK(module_id IN('M21','M22','M23','M25','M27')),
 setting_key varchar(60) NOT NULL CHECK(setting_key ~ '^[a-z][a-z0-9_]{2,59}$'),
 value jsonb NOT NULL CHECK(jsonb_typeof(value) IN('number','array') AND octet_length(value::text)<=16384),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 updated_by uuid NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,module_id,setting_key)
);
CREATE TABLE medicuria_operations.facility_setting_history(
 change_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 module_id varchar(3) NOT NULL CHECK(module_id IN('M21','M22','M23','M25','M27')),
 setting_key varchar(60) NOT NULL,
 version bigint NOT NULL CHECK(version>=1),
 previous_value jsonb,
 value jsonb NOT NULL,
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 actor_id uuid NOT NULL,
 command_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,module_id,setting_key,version),
 UNIQUE(cell_id,facility_id,actor_id,command_id)
);
CREATE FUNCTION medicuria_operations.protect_facility_settings() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_TABLE_NAME='facility_setting_history' OR TG_OP IN('DELETE','TRUNCATE') THEN
  RAISE EXCEPTION 'facility setting history is permanent' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF NEW.version<>OLD.version+1 OR (NEW.cell_id,NEW.facility_id,NEW.module_id,NEW.setting_key) IS DISTINCT FROM (OLD.cell_id,OLD.facility_id,OLD.module_id,OLD.setting_key) THEN
  RAISE EXCEPTION 'facility setting version must advance by one' USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER facility_settings_protect BEFORE UPDATE OR DELETE ON medicuria_operations.facility_settings FOR EACH ROW EXECUTE FUNCTION medicuria_operations.protect_facility_settings();
CREATE TRIGGER facility_settings_no_truncate BEFORE TRUNCATE ON medicuria_operations.facility_settings FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.protect_facility_settings();
CREATE TRIGGER facility_setting_history_protect BEFORE UPDATE OR DELETE ON medicuria_operations.facility_setting_history FOR EACH ROW EXECUTE FUNCTION medicuria_operations.protect_facility_settings();
CREATE TRIGGER facility_setting_history_no_truncate BEFORE TRUNCATE ON medicuria_operations.facility_setting_history FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.protect_facility_settings();
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['facility_settings','facility_setting_history'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY facility_settings_scope ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $rls$;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.facility_settings TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.facility_setting_history TO medicuria_operations_runtime;
REVOKE ALL ON FUNCTION medicuria_operations.protect_facility_settings() FROM PUBLIC;
-- The M39 cell write fence covers the new tables as well.
DO $$ BEGIN
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $$;

-- Pick lists a hospital may extend. The service accepts only a code of the facility list; the database keeps the code format and width.
ALTER TABLE IF EXISTS medicuria_operations.procurement_returns DROP CONSTRAINT procurement_returns_reason_code_check, ADD CONSTRAINT procurement_returns_reason_code_check CHECK(reason_code ~ '^[A-Z][A-Z0-9_]+$');
ALTER TABLE IF EXISTS medicuria_operations.procurement_supplier_documents DROP CONSTRAINT procurement_supplier_documents_doc_kind_check, ADD CONSTRAINT procurement_supplier_documents_doc_kind_check CHECK(doc_kind ~ '^[A-Z][A-Z0-9_]+$');
ALTER TABLE IF EXISTS medicuria_operations.stock_adjustments DROP CONSTRAINT stock_adjustments_reason_code_check, ADD CONSTRAINT stock_adjustments_reason_code_check CHECK(reason_code ~ '^[A-Z][A-Z0-9_]+$');
ALTER TABLE IF EXISTS medicuria_operations.pm_safety_holds DROP CONSTRAINT pm_safety_holds_reason_code_check, ADD CONSTRAINT pm_safety_holds_reason_code_check CHECK(reason_code ~ '^[A-Z][A-Z0-9_]+$');
ALTER TABLE IF EXISTS medicuria_operations.pm_service_references DROP CONSTRAINT pm_service_references_kind_check, ADD CONSTRAINT pm_service_references_kind_check CHECK(kind ~ '^[A-Z][A-Z0-9_]+$');
ALTER TABLE IF EXISTS medicuria_operations.transport_exceptions DROP CONSTRAINT transport_exceptions_kind_check, ADD CONSTRAINT transport_exceptions_kind_check CHECK(kind ~ '^[A-Z][A-Z0-9_]+$');
COMMIT;
