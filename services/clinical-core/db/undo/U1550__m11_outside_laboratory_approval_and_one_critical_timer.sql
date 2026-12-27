-- MEDICURIA U1550 - takes V1550 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It stops when a hospital uses one of the two choices: a laboratory approved by the person who added it, or minutes set in the control panel, would lose their meaning.
-- The migrator's list (medicuria_migrator.applied) still names V1550 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE lab_settings_versions, lab_outside_laboratories IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM lab_settings_versions WHERE NOT outside_lab_second_person OR critical_escalation_from_panel)
  OR EXISTS (SELECT 1 FROM lab_outside_laboratories WHERE single_person_allowed) THEN
  RAISE EXCEPTION 'the hospital uses the choices of V1550: keep V1550';
 END IF;
END $u$;
DROP TRIGGER lab_outside_laboratories_stamp ON lab_outside_laboratories;
DROP FUNCTION lab_outside_laboratories_stamp();
ALTER TABLE lab_outside_laboratories DROP CONSTRAINT lab_outside_laboratories_two_people;
ALTER TABLE lab_outside_laboratories ADD CHECK (approved_by IS NULL OR approved_by <> proposed_by);
ALTER TABLE lab_outside_laboratories DROP COLUMN single_person_allowed;
ALTER TABLE lab_settings_versions DROP COLUMN outside_lab_second_person, DROP COLUMN critical_escalation_from_panel;
COMMIT;
