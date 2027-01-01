-- MEDICURIA V1851 (M22, additive): a dose given on a ward lowers the stock of the department by itself (owner, 28 December 2026).
-- "Medication used in wards for all admitted patients comes directly from stock. Show their stock history, and it goes down as it is administered."
--  * department_stock_movements: a line may now come from one dose (dose_ref, dose_seq 0, kind USED) or from the correction of that dose (dose_seq 1 and
--    up, kind CORRECTED: the opposite line of a dose entered in error, or the difference of an amended dose). One dose and one correction write one line:
--    the unique index refuses a second. The line names the patient (reference and hospital number) and the ward; its actor is the nurse who gave the dose.
--  * A line of a dose is never refused. Setting department_stock_dose_below_zero (1 = shipped): the quantity held may go below zero. 0: the book stops at
--    zero and the line says how much was missing (short_by). Either way the article is marked "to count" until somebody of the department counts it.
--    The setting in force is stamped on the line (below_zero_allowed), so PostgreSQL decides with the same value as the service. A line written by hand
--    is still refused when it takes more than the department holds.
--  * department_stock_balances: to_count, and what the head of department sets for one article: the level under which it shows as low (reorder_level) and
--    how much of the dose unit one counted unit holds (dose_per_unit with dose_unit: 500 with mg = one tablet of 500 mg). Without it a dose takes one unit.
--  * Setting every_department_requests_medicines (1 = shipped): every department may ask the stores for medicines, not only those named in
--    medicine_request_units. The guard of V1289 reads it, so PostgreSQL still refuses what the service refuses.
--  * The doses arrive from the clinical service over POST .../department-stock/doses (its relay DoseStockRelay, right m22:dose_use).
-- No stored line changes. Undo: U1851.
BEGIN;

ALTER TABLE medicuria_operations.department_stock_movements
 ADD COLUMN dose_ref uuid,
 ADD COLUMN dose_seq integer,
 ADD COLUMN patient_ref uuid,
 ADD COLUMN patient_label varchar(80),
 ADD COLUMN ward_code varchar(32),
 ADD COLUMN below_zero_allowed boolean,
 ADD COLUMN short_by bigint NOT NULL DEFAULT 0 CONSTRAINT department_stock_movements_short_by_check CHECK(short_by BETWEEN 0 AND 1000000000),
 DROP CONSTRAINT department_stock_movements_kind_check,
 DROP CONSTRAINT department_stock_movements_balance_after_check,
 DROP CONSTRAINT department_stock_movements_direction,
 ADD CONSTRAINT department_stock_movements_kind_check CHECK(kind IN('RECEIVED','USED','RETURNED','EXPIRED','ADJUSTED','CORRECTED')),
 ADD CONSTRAINT department_stock_movements_balance_after_check CHECK(balance_after BETWEEN -1000000000 AND 1000000000),
 -- A use by a dose may be zero: the book held nothing and may not go below zero (short_by says what was missing).
 ADD CONSTRAINT department_stock_movements_direction CHECK((kind='RECEIVED' AND quantity>0) OR (kind='USED' AND (quantity<0 OR (dose_ref IS NOT NULL AND quantity=0)))
  OR (kind IN('RETURNED','EXPIRED') AND quantity<0) OR kind IN('ADJUSTED','CORRECTED')),
 ADD CONSTRAINT department_stock_movements_dose CHECK((dose_ref IS NULL AND dose_seq IS NULL AND patient_ref IS NULL AND kind<>'CORRECTED' AND short_by=0)
  OR (dose_ref IS NOT NULL AND ((kind='USED' AND dose_seq=0) OR (kind='CORRECTED' AND dose_seq>=1))));
-- One dose, and one correction of it, writes one line: a dose read twice adds nothing.
CREATE UNIQUE INDEX department_stock_movements_dose_once ON medicuria_operations.department_stock_movements(cell_id,facility_id,dose_ref,dose_seq) WHERE dose_ref IS NOT NULL;

ALTER TABLE medicuria_operations.department_stock_balances
 DROP CONSTRAINT department_stock_balances_quantity_check,
 ADD CONSTRAINT department_stock_balances_quantity_check CHECK(quantity BETWEEN -1000000000 AND 1000000000),
 ADD COLUMN to_count boolean NOT NULL DEFAULT false,
 ADD COLUMN reorder_level bigint CONSTRAINT department_stock_balances_reorder_level_check CHECK(reorder_level BETWEEN 0 AND 1000000000),
 ADD COLUMN dose_unit varchar(40),
 ADD COLUMN dose_per_unit numeric(18,6) CONSTRAINT department_stock_balances_dose_per_unit_check CHECK(dose_per_unit>0 AND dose_per_unit<=1000000000),
 ADD COLUMN settings_by uuid,
 ADD COLUMN settings_at timestamptz,
 ADD CONSTRAINT department_stock_balances_dose_unit CHECK((dose_unit IS NULL)=(dose_per_unit IS NULL) AND (dose_unit IS NULL OR length(btrim(dose_unit))>=1));

-- The guard of V1850 with the lines of a dose.
CREATE OR REPLACE FUNCTION medicuria_operations.department_stock_movement_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE held bigint; left_over bigint;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'the stock book of a department is only ever added to' USING ERRCODE='23514'; END IF;
 INSERT INTO medicuria_operations.department_stock_balances AS b(cell_id,facility_id,unit_code,item_key,item_id,medicine_code,item_name,unit,quantity)
  VALUES(NEW.cell_id,NEW.facility_id,NEW.unit_code,NEW.item_key,NEW.item_id,NEW.medicine_code,NEW.item_name,NEW.unit,0)
  ON CONFLICT(cell_id,facility_id,unit_code,item_key) DO UPDATE SET updated_at=clock_timestamp()
  RETURNING b.quantity INTO held;
 -- What a writer sent for these two is ignored.
 NEW.short_by:=0; NEW.below_zero_allowed:=NULL;
 IF NEW.dose_ref IS NOT NULL THEN
  NEW.below_zero_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','department_stock_dose_below_zero',1)=1;
  IF NEW.quantity<0 AND held+NEW.quantity<0 AND NOT NEW.below_zero_allowed THEN
   left_over:=GREATEST(held,0);
   NEW.short_by:=-NEW.quantity-left_over;
   NEW.quantity:=-left_over;
  END IF;
 ELSIF NEW.quantity<0 AND held+NEW.quantity<0 THEN
  RAISE EXCEPTION 'department % holds less of % than this line takes', NEW.unit_code, NEW.item_key USING ERRCODE='23514';
 END IF;
 held:=held+NEW.quantity;
 IF held>1000000000 OR held<-1000000000 THEN RAISE EXCEPTION 'quantity out of range' USING ERRCODE='23514'; END IF;
 -- To count: a dose took more than the book held. A count ends it.
 UPDATE medicuria_operations.department_stock_balances SET quantity=held,updated_at=clock_timestamp(),
   to_count=CASE WHEN NEW.kind='ADJUSTED' THEN false WHEN NEW.dose_ref IS NOT NULL AND (held<0 OR NEW.short_by>0) THEN true ELSE to_count END
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND unit_code=NEW.unit_code AND item_key=NEW.item_key;
 NEW.balance_after:=held;
 -- The cupboard figure of the ward par level is this quantity, and never below nothing.
 IF NEW.item_id IS NOT NULL THEN
  UPDATE medicuria_operations.stock_par_levels SET cupboard_quantity=GREATEST(held,0),updated_by=NEW.actor_id,updated_at=clock_timestamp()
   WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND unit_code=NEW.unit_code AND item_id=NEW.item_id AND cupboard_quantity<>GREATEST(held,0);
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.department_stock_movement_guard() FROM PUBLIC;

CREATE OR REPLACE FUNCTION medicuria_operations.stock_par_level_cupboard_follows_book() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE held bigint;
BEGIN
 SELECT b.quantity INTO held FROM medicuria_operations.department_stock_balances b
  WHERE b.cell_id=NEW.cell_id AND b.facility_id=NEW.facility_id AND b.unit_code=NEW.unit_code AND b.item_key='ITEM:'||NEW.item_id::text;
 IF FOUND THEN NEW.cupboard_quantity:=GREATEST(held,0); END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.stock_par_level_cupboard_follows_book() FROM PUBLIC;

-- The guard of V1289 with the setting every_department_requests_medicines: on (shipped), any department may ask; off, only those of medicine_request_units.
CREATE OR REPLACE FUNCTION medicuria_operations.m22_medicine_request_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE allowed jsonb;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'medicine requests are never deleted' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' THEN
  SELECT value INTO allowed FROM medicuria_operations.facility_settings
   WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND module_id='M22' AND setting_key='medicine_request_units';
  IF NEW.status<>'WAITING' THEN RAISE EXCEPTION 'a medicine request starts waiting for the stores' USING ERRCODE='23514'; END IF;
  -- No stored list means the shipped one: the pharmacy.
  IF medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M22','every_department_requests_medicines',1)=0
   AND ((allowed IS NULL AND NEW.unit_code<>'PHARMACY')
    OR (allowed IS NOT NULL AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(allowed) e WHERE e->>'code'=NEW.unit_code))) THEN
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
REVOKE ALL ON FUNCTION medicuria_operations.m22_medicine_request_guard() FROM PUBLIC;

COMMIT;
