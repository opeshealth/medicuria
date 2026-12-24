-- MEDICURIA U1417 (operations-core) - takes V1417 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- The reason and time of a decision must not be lost: with one of them stored this file stops and changes nothing.
-- The migrator's list (medicuria_migrator.applied) still names V1417 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_operations.stock_disposals IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.stock_disposals WHERE decided_at IS NOT NULL OR decision_note IS NOT NULL) THEN RAISE EXCEPTION 'decisions are recorded with their time: keep V1417'; END IF;
END $u$;
DROP INDEX medicuria_operations.stock_disposals_decided;
ALTER TABLE medicuria_operations.stock_disposals DROP COLUMN decided_at, DROP COLUMN decision_note;
COMMIT;
