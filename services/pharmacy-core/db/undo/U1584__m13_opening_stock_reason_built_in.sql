-- Undo of V1584. Run by a person, never by the migrator, and only after the earlier pharmacy-core runs again. It stops when a file was applied with the
-- built-in reason: those receipts name no list, and the register is never rewritten.
-- The migrator's list (medicuria_migrator.applied) still names V1584 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_pharmacy.movement_requests IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_pharmacy.movement_requests WHERE reason_config_id IS NULL) THEN
  RAISE EXCEPTION 'an opening stock file was applied with the built-in reason: V1584 is not undone';
 END IF;
END $u$;
DROP TRIGGER movement_opening_stock_reason ON medicuria_pharmacy.movement_requests;
DROP FUNCTION medicuria_pharmacy.guard_opening_stock_reason();
ALTER TABLE medicuria_pharmacy.movement_requests DROP CONSTRAINT movement_requests_reason_source;
ALTER TABLE medicuria_pharmacy.movement_requests ALTER COLUMN reason_config_id SET NOT NULL;
COMMIT;
