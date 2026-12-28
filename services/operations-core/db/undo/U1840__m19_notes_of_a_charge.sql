-- Undo of V1840. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops when a charge holds notes: a charge is only ever added to, and dropping the column would erase what a person wrote on it.
-- The earlier service runs with the column in place (it never names it), so a hospital with notes simply keeps V1840.
BEGIN;
SET LOCAL lock_timeout='10s';
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
LOCK TABLE medicuria_operations.m19_charges IN ACCESS EXCLUSIVE MODE;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.m19_charges WHERE notes IS NOT NULL) THEN RAISE EXCEPTION 'notes are written on charges: keep V1840'; END IF;
END $u$;
ALTER TABLE medicuria_operations.m19_charges DROP COLUMN notes;
COMMIT;
