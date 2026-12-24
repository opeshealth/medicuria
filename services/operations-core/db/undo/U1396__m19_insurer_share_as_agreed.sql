-- MEDICURIA U1396 (operations-core) - takes V1396 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- The lines say who billed a share other than the agreed one, and why. They must not be lost: with one such line this file stops and changes nothing.
-- The earlier service does not need the undo; it ignores the table.
-- The migrator's list (medicuria_migrator.applied) still names V1396 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_operations.m19_payer_share_checks IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.m19_payer_share_checks) THEN RAISE EXCEPTION 'share checks are recorded: keep V1396'; END IF;
END $u$;
DROP TRIGGER m19_payer_share_never_silent ON medicuria_operations.m19_payer_allocations;
DROP TABLE medicuria_operations.m19_payer_share_checks;
DROP FUNCTION medicuria_operations.m19_share_never_silent();
DROP FUNCTION medicuria_operations.m19_share_check_unchangeable();
COMMIT;
