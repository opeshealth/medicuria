-- MEDICURIA U1460 (operations-core) - takes V1460 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- A recorded rule must not be lost: with one stored this file stops and changes nothing.
-- The migrator's list (medicuria_migrator.applied) still names V1460 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_operations.procurement_receipt_lines,medicuria_operations.stock_intake_holds IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.procurement_receipt_lines WHERE short_dated_rule IS NOT NULL)
 THEN RAISE EXCEPTION 'receipts are recorded with their rule: keep V1460'; END IF;
END $u$;
DROP TRIGGER m22_short_dated_release ON medicuria_operations.stock_intake_holds;
DROP FUNCTION medicuria_operations.m22_short_dated_release_guard();
DROP TRIGGER m21_short_dated_receipt ON medicuria_operations.procurement_receipt_lines;
DROP FUNCTION medicuria_operations.m21_short_dated_receipt_guard();
ALTER TABLE medicuria_operations.procurement_receipt_lines DROP COLUMN short_dated_rule;
COMMIT;
