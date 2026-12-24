-- MEDICURIA U1393 (operations-core) - takes V1393 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- The rows say who left owing what. They must not be lost: with one night release copied this file stops and changes nothing. The earlier service does
-- not need the undo; it ignores both tables.
-- The migrator's list (medicuria_migrator.applied) still names V1393 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_operations.m19_night_releases,medicuria_operations.m19_night_answers IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.m19_night_releases) THEN RAISE EXCEPTION 'night releases are recorded: keep V1393'; END IF;
END $u$;
DROP TABLE medicuria_operations.m19_night_releases;
DROP TABLE medicuria_operations.m19_night_answers;
DROP FUNCTION medicuria_operations.m19_night_rows_unchangeable();
COMMIT;
