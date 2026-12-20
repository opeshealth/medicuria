-- V1276: M22 facility setting reception_stock_unit (2026-12-20). The value is stored in the generic V200 facility_settings table
-- (audit + history written by FacilitySettings.change in the same transaction). This trigger makes PostgreSQL enforce what the Java
-- code assumes: the value names exactly one request unit, and that unit exists for the facility once its units are seeded.
CREATE OR REPLACE FUNCTION medicuria_operations.m22_reception_stock_unit_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE unit text;
BEGIN
 IF NEW.module_id <> 'M22' OR NEW.setting_key <> 'reception_stock_unit' THEN RETURN NEW; END IF;
 IF jsonb_typeof(NEW.value) <> 'array' OR jsonb_array_length(NEW.value) <> 1 THEN
  RAISE EXCEPTION 'reception_stock_unit holds exactly one unit code' USING ERRCODE = '23514';
 END IF;
 unit := NEW.value->0->>'code';
 IF unit IS NULL OR unit !~ '^[A-Z0-9_]{2,32}$' THEN
  RAISE EXCEPTION 'reception_stock_unit code is not a unit code' USING ERRCODE = '23514';
 END IF;
 -- Once the facility has request units, the chosen code must be one of its active units.
 IF EXISTS (SELECT 1 FROM medicuria_operations.stock_request_units u WHERE u.cell_id = NEW.cell_id AND u.facility_id = NEW.facility_id)
    AND NOT EXISTS (SELECT 1 FROM medicuria_operations.stock_request_units u WHERE u.cell_id = NEW.cell_id AND u.facility_id = NEW.facility_id
                    AND u.unit_code = unit AND u.active) THEN
  RAISE EXCEPTION 'reception_stock_unit % is not an active request unit', unit USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS m22_reception_stock_unit_guard ON medicuria_operations.facility_settings;
CREATE TRIGGER m22_reception_stock_unit_guard BEFORE INSERT OR UPDATE ON medicuria_operations.facility_settings
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m22_reception_stock_unit_guard();
