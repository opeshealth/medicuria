-- MEDICURIA U1850 (operations-core) - takes V1850 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops when a department wrote anything in its stock book other than the opening figures: that history would be lost. The cupboard figures of the
-- ward par levels stay as they are.
-- The migrator's list (medicuria_migrator.applied) still names V1850 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_operations.department_stock_movements, medicuria_operations.department_stock_balances, medicuria_operations.stock_par_levels IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.department_stock_movements WHERE NOT(kind='ADJUSTED' AND command_id IS NULL AND note LIKE 'Opening figure:%')) THEN
  RAISE EXCEPTION 'a department wrote in its stock book: keep V1850'; END IF;
END $u$;
DROP TRIGGER a_stock_par_level_cupboard_follows_book ON medicuria_operations.stock_par_levels;
DROP FUNCTION medicuria_operations.stock_par_level_cupboard_follows_book();
DROP TABLE medicuria_operations.department_stock_movements;
DROP FUNCTION medicuria_operations.department_stock_movement_guard();
DROP TABLE medicuria_operations.department_stock_balances;
COMMIT;
