-- Undo of V1583. Run by a person, never by the migrator, and only after the earlier pharmacy-core runs again. It stops when a file was sent in: the
-- receipts an applied file wrote stay in the register (movement_requests, stock_ledger), and the record of who sent and applied it must not be lost.
-- The migrator's list (medicuria_migrator.applied) still names V1583 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_pharmacy.opening_imports, medicuria_pharmacy.opening_import_lines IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_pharmacy.opening_imports) THEN
  RAISE EXCEPTION 'an opening stock file was sent in: V1583 is not undone';
 END IF;
END $u$;
DROP TABLE medicuria_pharmacy.opening_import_lines;
DROP FUNCTION medicuria_pharmacy.guard_opening_import_line();
DROP TABLE medicuria_pharmacy.opening_imports;
DROP FUNCTION medicuria_pharmacy.guard_opening_import();
DROP FUNCTION medicuria_pharmacy.opening_stock_count_again(text);
DROP FUNCTION medicuria_pharmacy.opening_stock_approver_jobs(uuid,uuid);
COMMIT;
