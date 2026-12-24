-- MEDICURIA U111 - takes V111 back. Run by a person, never by the migrator, and only after the earlier specialty-core runs again.
-- Not needed as long as specialty_sessions_wait_for_payment is off: nothing is written to the table then. The rows say what was charged before a session
-- and on what ground it started. They must not be lost: with one row this file stops and changes nothing.
-- The migrator's list (medicuria_migrator.applied) still names V111 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_specialty.planned_sessions IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_specialty.planned_sessions) THEN RAISE EXCEPTION 'planned sessions are recorded: keep V111'; END IF;
END $u$;
DROP TABLE medicuria_specialty.planned_sessions;
DROP FUNCTION medicuria_specialty.planned_session_guard();
COMMIT;
