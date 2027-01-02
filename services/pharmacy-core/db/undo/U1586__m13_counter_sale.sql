-- Undo of V1586. Run by a person, never by the migrator, and only after the earlier pharmacy-core runs again. It stops when a medicine was marked or sold:
-- the stock a sale took stays in the ledger, and who sold what must not be lost. To stop selling, switch the setting off; this file is not needed for that.
-- The migrator's list (medicuria_migrator.applied) still names V1586 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_pharmacy.stock_ledger, medicuria_pharmacy.counter_sales, medicuria_pharmacy.counter_sale_lines, medicuria_pharmacy.counter_sale_returns, medicuria_pharmacy.counter_sale_marks IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_pharmacy.counter_sales) OR EXISTS(SELECT 1 FROM medicuria_pharmacy.counter_sale_marks) THEN
  RAISE EXCEPTION 'records of V1586 exist: keep it';
 END IF;
END $u$;
DROP TRIGGER stock_ledger_counter_sale_return_guard ON medicuria_pharmacy.stock_ledger;
DROP FUNCTION medicuria_pharmacy.guard_ledger_counter_sale_return();
DROP TRIGGER stock_ledger_counter_sale_guard ON medicuria_pharmacy.stock_ledger;
DROP FUNCTION medicuria_pharmacy.guard_ledger_counter_sale();
CREATE OR REPLACE FUNCTION medicuria_pharmacy.guard_ledger_destroyed() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE o text;
BEGIN
 IF NEW.movement_id IS NOT NULL THEN
  SELECT r.return_outcome INTO o FROM medicuria_pharmacy.movement_requests r WHERE r.cell_id = NEW.cell_id AND r.facility_id = NEW.facility_id AND r.movement_id = NEW.movement_id;
  IF o = 'DESTROY' THEN RAISE EXCEPTION 'a return to be destroyed never enters stock' USING ERRCODE = '23514'; END IF;
  IF o = 'QUARANTINE' AND NOT medicuria_pharmacy.is_quarantine_place(NEW.cell_id,NEW.facility_id,NEW.location_code) THEN
   RAISE EXCEPTION 'a quarantined return enters a quarantine place only' USING ERRCODE = '23514'; END IF;
 END IF;
 IF NEW.entry_type IN ('RESERVE','WARD_USE') AND medicuria_pharmacy.is_quarantine_place(NEW.cell_id,NEW.facility_id,NEW.location_code) THEN
  RAISE EXCEPTION 'nothing is given from a quarantine place' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
ALTER TABLE medicuria_pharmacy.stock_ledger DROP CONSTRAINT stock_ledger_entry_shape, DROP COLUMN counter_sale_return_id, DROP COLUMN counter_sale_id, DROP COLUMN counter_sale_line,
 ADD CONSTRAINT stock_ledger_entry_shape CHECK(
   (entry_type IN ('RECEIPT','RETURN','ADJUST_IN','TRANSFER_IN') AND on_hand_delta > 0 AND reserved_delta = 0)
    OR (entry_type IN ('ADJUST_OUT','TRANSFER_OUT','WARD_USE') AND on_hand_delta < 0 AND reserved_delta = 0)
    OR (entry_type = 'RESERVE' AND on_hand_delta = 0 AND reserved_delta > 0)
    OR (entry_type = 'UNRESERVE' AND on_hand_delta = 0 AND reserved_delta < 0)
    OR (entry_type = 'DISPENSE' AND on_hand_delta < 0 AND reserved_delta = on_hand_delta));
DROP TABLE medicuria_pharmacy.counter_sale_returns;
DROP FUNCTION medicuria_pharmacy.guard_counter_sale_return_complete();
DROP FUNCTION medicuria_pharmacy.guard_counter_sale_return();
DROP TABLE medicuria_pharmacy.counter_sale_lines;
DROP FUNCTION medicuria_pharmacy.guard_counter_sale_line();
DROP TABLE medicuria_pharmacy.counter_sales;
DROP FUNCTION medicuria_pharmacy.guard_counter_sale_complete();
DROP FUNCTION medicuria_pharmacy.guard_counter_sale();
DROP TABLE medicuria_pharmacy.counter_sale_marks;
DROP FUNCTION medicuria_pharmacy.guard_counter_sale_mark();
DROP FUNCTION medicuria_pharmacy.counter_sale_jobs(uuid,uuid,text);
DROP FUNCTION medicuria_pharmacy.counter_sale_on(uuid,uuid);
DROP FUNCTION medicuria_pharmacy.dispensing_setting(uuid,uuid,text);
COMMIT;
