-- MEDICURIA U1701 - takes V1701 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It refuses while a round holds a check that was not asked: "not asked" is never turned into "not done".
-- The migrator's list (medicuria_migrator.applied) still names V1701 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
DO $keep$ BEGIN
 IF EXISTS (SELECT 1 FROM ward_rounds WHERE check_pain IS NULL OR check_position IS NULL OR check_toileting IS NULL OR check_possessions IS NULL OR check_iv_site IS NULL OR check_skin_falls IS NULL) THEN
  RAISE EXCEPTION 'U1701 stopped: rounds hold checks that were not asked';
 END IF;
END $keep$;
ALTER TABLE ward_rounds
 DROP CONSTRAINT ward_rounds_not_asked_needs_note,
 ALTER COLUMN check_pain SET NOT NULL,
 ALTER COLUMN check_position SET NOT NULL,
 ALTER COLUMN check_toileting SET NOT NULL,
 ALTER COLUMN check_possessions SET NOT NULL,
 ALTER COLUMN check_iv_site SET NOT NULL,
 ALTER COLUMN check_skin_falls SET NOT NULL;
COMMIT;
