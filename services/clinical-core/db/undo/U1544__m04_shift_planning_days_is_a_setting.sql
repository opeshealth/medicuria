-- MEDICURIA U1544 - takes V1544 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It stops when a hospital chose another number of days than 14: that choice would be lost.
-- The migrator's list (medicuria_migrator.applied) still names V1544 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE adt_ward_list_settings IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM adt_ward_list_settings WHERE shift_plan_days <> 14) THEN
  RAISE EXCEPTION 'the hospital uses the choice of V1544: keep V1544';
 END IF;
END $u$;
ALTER TABLE adt_ward_list_settings DROP COLUMN shift_plan_days;
COMMIT;
