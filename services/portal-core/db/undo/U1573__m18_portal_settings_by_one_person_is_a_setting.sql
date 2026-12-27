-- MEDICURIA U1573 - takes V1573 back. Run by a person, never by the migrator, and only after the earlier portal-core runs again.
-- Not needed to ask for a second person again: save the setting as yes. When one person has decided a change, or the setting was changed, this file stops
-- and changes nothing, because the old check would refuse those rows and the history of the setting must not be lost.
-- The migrator's list (medicuria_migrator.applied) still names V1573 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_portal.setting_changes IN ACCESS EXCLUSIVE MODE;
-- With row-level security off, a login that may not see everything gets an error instead of a wrong "none".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_portal.setting_changes WHERE decided_by=requested_by OR setting_key='m18.settingsSecondPerson') THEN
  RAISE EXCEPTION 'one person has decided a portal setting, or the setting was changed: keep V1573'; END IF;
END $u$;
DROP TRIGGER a_m18_setting_change_alone_stamp ON medicuria_portal.setting_changes;
DROP FUNCTION medicuria_portal.setting_change_alone_stamp();
ALTER TABLE medicuria_portal.setting_changes DROP CONSTRAINT setting_changes_other_person_decides,DROP COLUMN single_person_allowed,
 ADD CONSTRAINT setting_changes_check2 CHECK(decided_by IS NULL OR decided_by<>requested_by),
 DROP CONSTRAINT setting_changes_setting_key_check;
ALTER TABLE medicuria_portal.setting_changes ADD CONSTRAINT setting_changes_setting_key_check CHECK(setting_key IN
 ('m18.portalOpen','m18.resultsReleaseHours','m18.patientAppointmentRequests','m18.onePersonOpensAccount'));
COMMIT;
