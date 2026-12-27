-- MEDICURIA U1570 - takes V1570 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It stops when a patient arrived in a way that the earlier check refuses.
-- The migrator's list (medicuria_migrator.applied) still names V1570 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE m03_emergency_intakes, m03_emergency_known_arrivals IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM m03_emergency_intakes WHERE arrival_mode !~ '^[A-Z][A-Z0-9_]{2,31}$')
    OR EXISTS (SELECT 1 FROM m03_emergency_known_arrivals WHERE arrival_mode !~ '^[A-Z][A-Z0-9_]{2,31}$') THEN
  RAISE EXCEPTION 'the hospital uses the choice of V1570: keep V1570';
 END IF;
END $u$;
ALTER TABLE m03_emergency_intakes DROP CONSTRAINT m03_emergency_intakes_arrival_mode_words;
ALTER TABLE m03_emergency_intakes ADD CHECK (arrival_mode ~ '^[A-Z][A-Z0-9_]{2,31}$');
ALTER TABLE m03_emergency_known_arrivals DROP CONSTRAINT m03_emergency_known_arrivals_arrival_mode_words;
ALTER TABLE m03_emergency_known_arrivals ADD CHECK (arrival_mode ~ '^[A-Z][A-Z0-9_]{2,31}$');
COMMIT;
