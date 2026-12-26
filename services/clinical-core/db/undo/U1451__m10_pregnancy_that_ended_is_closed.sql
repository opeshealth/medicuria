-- MEDICURIA U1451 - takes V1451 and R1451 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again: the newer
-- one reads this table for its list of pregnancies. A closure somebody recorded is never lost: with one this file stops and changes nothing.
-- The migrator's list (medicuria_migrator.applied) still names V1451 and R1451 afterwards: remove those two lines by hand, or it will not apply them again.
BEGIN;
LOCK TABLE maternity_pregnancy_closures IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM maternity_pregnancy_closures) THEN
  RAISE EXCEPTION 'staff closed pregnancies with a reason: keep V1451';
 END IF;
END $u$;
DROP TRIGGER maternity_labours_open_pregnancy ON maternity_labours;
DROP TRIGGER maternity_antenatal_visits_open_pregnancy ON maternity_antenatal_visits;
DROP TRIGGER maternity_planned_care_open_pregnancy ON maternity_planned_care;
DROP POLICY m10_maternity_v1451_outbox_insert ON clinical_outbox;
DROP TABLE maternity_pregnancy_closures;
DROP FUNCTION maternity_open_pregnancy_guard();
DROP FUNCTION maternity_pregnancy_closures_guard();
COMMIT;
