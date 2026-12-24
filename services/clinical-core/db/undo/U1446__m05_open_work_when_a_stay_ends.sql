-- MEDICURIA U1446 - takes V1446 and R1446 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- The rows say who decided to cancel or keep a patient's open work. They must not be lost: with one row this file stops and changes nothing.
-- The migrator's list (medicuria_migrator.applied) still names V1446 and R1446 afterwards: remove those two lines by hand, or it will not apply them again.
BEGIN;
LOCK TABLE stay_open_work_decisions IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM stay_open_work_decisions) THEN RAISE EXCEPTION 'decisions about open work are recorded: keep V1446'; END IF;
END $u$;
DROP TABLE stay_open_work_decisions;
DROP FUNCTION stay_open_work_guard();
COMMIT;
