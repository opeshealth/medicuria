-- Undo of V1588. Run by a person, never by the migrator, and only after the earlier pharmacy-core runs again. It stops when a department supply was recorded:
-- the stock it took stays in the ledger, and who settled it must not be lost. To stop the hand-over, set the M22 setting medicine_receipts_lower_pharmacy_stock to 0.
-- The migrator's list (medicuria_migrator.applied) still names V1588 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_pharmacy.stock_ledger, medicuria_pharmacy.department_supplies IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_pharmacy.department_supplies) THEN RAISE EXCEPTION 'records of V1588 exist: keep it'; END IF;
END $u$;
DROP TRIGGER stock_ledger_department_supply_guard ON medicuria_pharmacy.stock_ledger;
DROP FUNCTION medicuria_pharmacy.guard_ledger_department_supply();
ALTER TABLE medicuria_pharmacy.stock_ledger DROP CONSTRAINT stock_ledger_entry_shape, DROP COLUMN department_supply_id,
 ADD CONSTRAINT stock_ledger_entry_shape CHECK(
   (entry_type IN ('RECEIPT','RETURN','ADJUST_IN','TRANSFER_IN','SALE_RETURN') AND on_hand_delta > 0 AND reserved_delta = 0)
    OR (entry_type IN ('ADJUST_OUT','TRANSFER_OUT','WARD_USE','COUNTER_SALE') AND on_hand_delta < 0 AND reserved_delta = 0)
    OR (entry_type = 'RESERVE' AND on_hand_delta = 0 AND reserved_delta > 0)
    OR (entry_type = 'UNRESERVE' AND on_hand_delta = 0 AND reserved_delta < 0)
    OR (entry_type = 'DISPENSE' AND on_hand_delta < 0 AND reserved_delta = on_hand_delta));
DROP TABLE medicuria_pharmacy.department_supplies;
DROP FUNCTION medicuria_pharmacy.guard_department_supply_complete();
DROP FUNCTION medicuria_pharmacy.guard_department_supply();
COMMIT;
