-- MEDICURIA U1631 - takes V1631 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It stops when a visit carries one of the antenatal card fields: that would be lost.
-- The migrator's list (medicuria_migrator.applied) still names V1631 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout = '10s';
LOCK TABLE maternity_antenatal_visits IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM maternity_antenatal_visits WHERE urine_protein IS NOT NULL OR haemoglobin_g_dl IS NOT NULL OR malaria_prevention_dose IS NOT NULL
    OR tetanus_dose IS NOT NULL OR iron_folate_given IS NOT NULL OR presentation IS NOT NULL) THEN
  RAISE EXCEPTION 'U1631 stopped: antenatal visits carry card fields (urine protein, haemoglobin, doses, iron, presentation) that would be lost';
 END IF;
END $u$;
ALTER TABLE maternity_antenatal_visits
 DROP COLUMN IF EXISTS urine_protein, DROP COLUMN IF EXISTS haemoglobin_g_dl, DROP COLUMN IF EXISTS malaria_prevention_dose,
 DROP COLUMN IF EXISTS tetanus_dose, DROP COLUMN IF EXISTS iron_folate_given, DROP COLUMN IF EXISTS presentation;
COMMIT;
