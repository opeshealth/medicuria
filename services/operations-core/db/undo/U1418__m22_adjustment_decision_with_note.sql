-- MEDICURIA U1418 (operations-core) - takes V1418 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- A recorded note must not be lost: with one stored this file stops and changes nothing.
-- The migrator's list (medicuria_migrator.applied) still names V1418 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_operations.stock_adjustments IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.stock_adjustments WHERE review_note IS NOT NULL) THEN RAISE EXCEPTION 'decisions are recorded with their note: keep V1418'; END IF;
END $u$;
ALTER TABLE medicuria_operations.stock_adjustments DROP COLUMN review_note;
COMMIT;
