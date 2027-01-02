-- MEDICURIA U1870 (operations-core) - takes V1870 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops when any opening stock file was sent in: the file and the opening figures it wrote in the ledger would lose their evidence. A hospital
-- that loaded its opening stock keeps V1870.
-- The migrator's list (medicuria_migrator.applied) still names V1870 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_operations.stock_opening_imports, medicuria_operations.stock_opening_import_lines, medicuria_operations.stock_movements IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.stock_opening_imports) OR EXISTS(SELECT 1 FROM medicuria_operations.stock_movements WHERE movement='OPENING_BALANCE') THEN
  RAISE EXCEPTION 'an opening stock file was sent in: keep V1870'; END IF;
END $u$;
DROP INDEX medicuria_operations.stock_movements_opening_once;
DROP TRIGGER stock_opening_movement_evidence ON medicuria_operations.stock_movements;
DROP FUNCTION medicuria_operations.stock_opening_movement_evidence();
DROP INDEX medicuria_operations.stock_movements_opening_import;
ALTER TABLE medicuria_operations.stock_movements
 DROP CONSTRAINT stock_movements_opening_adds,
 DROP CONSTRAINT stock_movements_opening_evidence,
 DROP COLUMN opening_import_id;
ALTER TABLE medicuria_operations.stock_movements DROP CONSTRAINT stock_movements_movement_check;
ALTER TABLE medicuria_operations.stock_movements ADD CONSTRAINT stock_movements_movement_check
 CHECK(movement IN ('RECEIVE','RESERVE','ISSUE','RELEASE','RETURN','ADJUST','TRANSFER_OUT','TRANSFER_IN',
  'RETURN_RESTOCKED','RETURN_DISPOSED','RETURN_TO_SUPPLIER'));
DROP TABLE medicuria_operations.stock_opening_import_lines;
DROP FUNCTION medicuria_operations.stock_opening_line_guard();
DROP TABLE medicuria_operations.stock_opening_imports;
DROP FUNCTION medicuria_operations.stock_opening_import_guard();
DROP FUNCTION medicuria_operations.stock_opening_approver_jobs(uuid,uuid);
COMMIT;
