-- MEDICURIA U1851 (operations-core) - takes V1851 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops when a dose wrote a line in a stock book, when a department holds less than nothing, or when a head of department set a level: that would be lost.
-- The guards of V1850 and V1289 come back as they were. Switch the clinical rule medication.ward_orders_from_department_stock off first.
-- The migrator's list (medicuria_migrator.applied) still names V1851 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_operations.department_stock_movements, medicuria_operations.department_stock_balances IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.department_stock_movements WHERE dose_ref IS NOT NULL OR kind='CORRECTED') THEN
  RAISE EXCEPTION 'a dose wrote in a stock book: keep V1851'; END IF;
 IF EXISTS(SELECT 1 FROM medicuria_operations.department_stock_balances WHERE quantity<0 OR to_count OR reorder_level IS NOT NULL OR dose_per_unit IS NOT NULL) THEN
  RAISE EXCEPTION 'a department holds less than nothing, or set a level for an article: keep V1851'; END IF;
END $u$;
DROP INDEX medicuria_operations.department_stock_movements_dose_once;
ALTER TABLE medicuria_operations.department_stock_movements
 DROP CONSTRAINT department_stock_movements_dose,
 DROP CONSTRAINT department_stock_movements_direction,
 DROP CONSTRAINT department_stock_movements_kind_check,
 DROP CONSTRAINT department_stock_movements_balance_after_check,
 DROP COLUMN dose_ref, DROP COLUMN dose_seq, DROP COLUMN patient_ref, DROP COLUMN patient_label, DROP COLUMN ward_code, DROP COLUMN below_zero_allowed, DROP COLUMN short_by,
 ADD CONSTRAINT department_stock_movements_kind_check CHECK(kind IN('RECEIVED','USED','RETURNED','EXPIRED','ADJUSTED')),
 ADD CONSTRAINT department_stock_movements_balance_after_check CHECK(balance_after>=0),
 ADD CONSTRAINT department_stock_movements_direction CHECK((kind='RECEIVED' AND quantity>0) OR (kind IN('USED','RETURNED','EXPIRED') AND quantity<0) OR kind='ADJUSTED');
ALTER TABLE medicuria_operations.department_stock_balances
 DROP CONSTRAINT department_stock_balances_dose_unit,
 DROP CONSTRAINT department_stock_balances_quantity_check,
 DROP COLUMN to_count, DROP COLUMN reorder_level, DROP COLUMN dose_unit, DROP COLUMN dose_per_unit, DROP COLUMN settings_by, DROP COLUMN settings_at,
 ADD CONSTRAINT department_stock_balances_quantity_check CHECK(quantity>=0 AND quantity<=1000000000);
CREATE OR REPLACE FUNCTION medicuria_operations.department_stock_movement_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE held bigint;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'the stock book of a department is only ever added to' USING ERRCODE='23514'; END IF;
 INSERT INTO medicuria_operations.department_stock_balances AS b(cell_id,facility_id,unit_code,item_key,item_id,medicine_code,item_name,unit,quantity)
  VALUES(NEW.cell_id,NEW.facility_id,NEW.unit_code,NEW.item_key,NEW.item_id,NEW.medicine_code,NEW.item_name,NEW.unit,0)
  ON CONFLICT(cell_id,facility_id,unit_code,item_key) DO UPDATE SET updated_at=clock_timestamp()
  RETURNING b.quantity INTO held;
 held:=held+NEW.quantity;
 IF held<0 THEN RAISE EXCEPTION 'department % holds less of % than this line takes', NEW.unit_code, NEW.item_key USING ERRCODE='23514'; END IF;
 IF held>1000000000 THEN RAISE EXCEPTION 'quantity out of range' USING ERRCODE='23514'; END IF;
 UPDATE medicuria_operations.department_stock_balances SET quantity=held,updated_at=clock_timestamp()
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND unit_code=NEW.unit_code AND item_key=NEW.item_key;
 NEW.balance_after:=held;
 -- The cupboard figure of the ward par level is this quantity.
 IF NEW.item_id IS NOT NULL THEN
  UPDATE medicuria_operations.stock_par_levels SET cupboard_quantity=held,updated_by=NEW.actor_id,updated_at=clock_timestamp()
   WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND unit_code=NEW.unit_code AND item_id=NEW.item_id AND cupboard_quantity<>held;
 END IF;
 RETURN NEW;
END $f$;
CREATE OR REPLACE FUNCTION medicuria_operations.stock_par_level_cupboard_follows_book() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE held bigint;
BEGIN
 SELECT b.quantity INTO held FROM medicuria_operations.department_stock_balances b
  WHERE b.cell_id=NEW.cell_id AND b.facility_id=NEW.facility_id AND b.unit_code=NEW.unit_code AND b.item_key='ITEM:'||NEW.item_id::text;
 IF FOUND THEN NEW.cupboard_quantity:=held; END IF;
 RETURN NEW;
END $f$;
CREATE OR REPLACE FUNCTION medicuria_operations.m22_medicine_request_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE allowed jsonb;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'medicine requests are never deleted' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' THEN
  SELECT value INTO allowed FROM medicuria_operations.facility_settings
   WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND module_id='M22' AND setting_key='medicine_request_units';
  IF NEW.status<>'WAITING' THEN RAISE EXCEPTION 'a medicine request starts waiting for the stores' USING ERRCODE='23514'; END IF;
  -- No stored row means the shipped default: the pharmacy only.
  IF (allowed IS NULL AND NEW.unit_code<>'PHARMACY')
   OR (allowed IS NOT NULL AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(allowed) e WHERE e->>'code'=NEW.unit_code)) THEN
   RAISE EXCEPTION 'unit % may not request medicines', NEW.unit_code USING ERRCODE='23514';
  END IF;
  RETURN NEW;
 END IF;
 IF NOT((OLD.status='WAITING' AND NEW.status IN('APPROVED','REJECTED')) OR (OLD.status='APPROVED' AND NEW.status='RECEIVED'))
  OR (NEW.supply_id,NEW.cell_id,NEW.facility_id,NEW.request_no,NEW.unit_code,NEW.medicine_code,NEW.medicine_name,NEW.quantity,NEW.unit,
      NEW.requested_by,NEW.requested_at)
   IS DISTINCT FROM
     (OLD.supply_id,OLD.cell_id,OLD.facility_id,OLD.request_no,OLD.unit_code,OLD.medicine_code,OLD.medicine_name,OLD.quantity,OLD.unit,
      OLD.requested_by,OLD.requested_at)
  OR (OLD.decided_by IS NOT NULL AND (NEW.decided_by,NEW.decided_at,NEW.decision_note) IS DISTINCT FROM (OLD.decided_by,OLD.decided_at,OLD.decision_note)) THEN
  RAISE EXCEPTION 'medicine request % cannot move from % to %', OLD.request_no, OLD.status, NEW.status USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
COMMIT;
