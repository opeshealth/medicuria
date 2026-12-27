-- MEDICURIA U1701 (operations-core) - takes V1701 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Afterwards a delay or problem of a trip is answered by another person in every case again, as V036 asks. Lost: the stamp; the answers and their audit stay.
-- The migrator's list (medicuria_migrator.applied) still names V1701 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
CREATE OR REPLACE FUNCTION medicuria_operations.m25_exception_resolver_independent() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.transport_exceptions e WHERE e.exception_id=NEW.exception_id AND e.raised_by=NEW.resolved_by) THEN
  RAISE EXCEPTION 'an exception must be resolved by a different actor than the one who raised it' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
ALTER TABLE medicuria_operations.transport_exception_resolutions DROP COLUMN single_person_allowed;
COMMIT;
