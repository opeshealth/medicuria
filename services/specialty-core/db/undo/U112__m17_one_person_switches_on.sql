-- MEDICURIA U112 - takes V112 back. Run by a person, never by the migrator, and only after the earlier specialty-core runs again.
-- Not needed to ask for a second person again: save the setting as no. When one person has switched something on, or the setting was changed, this file
-- stops and changes nothing, because the old check would refuse those rows and the history of the setting must not be lost.
-- The migrator's list (medicuria_migrator.applied) still names V112 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_specialty.package_activations,medicuria_specialty.pathways,medicuria_specialty.configuration_settings IN ACCESS EXCLUSIVE MODE;
-- With row-level security off, a login that may not see everything gets an error instead of a wrong "none".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_specialty.package_activations WHERE approved_by=proposed_by)
  OR EXISTS(SELECT 1 FROM medicuria_specialty.pathways WHERE approved_by=proposed_by)
  OR EXISTS(SELECT 1 FROM medicuria_specialty.configuration_settings) THEN RAISE EXCEPTION 'one person has switched on a programme, or the setting was changed: keep V112'; END IF;
END $u$;
DROP TRIGGER a_m17_single_person_stamp ON medicuria_specialty.package_activations;
DROP TRIGGER a_m17_single_person_stamp ON medicuria_specialty.pathways;
ALTER TABLE medicuria_specialty.package_activations DROP CONSTRAINT package_activations_independent_approver,DROP COLUMN single_person_allowed,
 ADD CONSTRAINT package_activations_check CHECK(status='PROPOSED' OR (approved_by IS NOT NULL AND approved_by<>proposed_by));
ALTER TABLE medicuria_specialty.pathways DROP CONSTRAINT pathways_independent_approver,DROP COLUMN single_person_allowed,
 ADD CONSTRAINT pathways_check CHECK(status='PROPOSED' OR (approved_by IS NOT NULL AND approved_by<>proposed_by));
DROP FUNCTION medicuria_specialty.single_person_stamp();
DROP FUNCTION medicuria_specialty.one_person_switches_on(uuid,uuid);
DROP TABLE medicuria_specialty.configuration_settings;
DROP FUNCTION medicuria_specialty.configuration_setting_guard();
COMMIT;
