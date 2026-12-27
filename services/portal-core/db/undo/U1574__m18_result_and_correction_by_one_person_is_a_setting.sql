-- MEDICURIA U1574 - takes V1574 back. Run by a person, never by the migrator, and only after the earlier portal-core runs again.
-- It stops when one person did both steps or the setting was changed. Remove V1574 from the migrator's list by hand afterwards.
BEGIN;
SET LOCAL lock_timeout='10s';
LOCK TABLE medicuria_portal.setting_changes,medicuria_portal.result_releases,medicuria_portal.correction_requests IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_portal.setting_changes WHERE setting_key='m18.resultsSecondPerson') OR EXISTS(SELECT 1 FROM medicuria_portal.result_releases WHERE released_by=requested_by)
  OR EXISTS(SELECT 1 FROM medicuria_portal.correction_requests WHERE resolved_by=opened_by) THEN RAISE EXCEPTION 'one person did both steps, or the setting was changed: keep V1574'; END IF;
END $u$;
DROP TRIGGER a_m18_answer_alone_stamp ON medicuria_portal.result_releases;
ALTER TABLE medicuria_portal.result_releases DROP CONSTRAINT result_releases_other_person;
ALTER TABLE medicuria_portal.result_releases DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_portal.result_releases ADD CHECK(released_by IS NULL OR released_by<>requested_by);
DROP TRIGGER a_m18_answer_alone_stamp ON medicuria_portal.correction_requests;
ALTER TABLE medicuria_portal.correction_requests DROP CONSTRAINT correction_requests_other_person;
ALTER TABLE medicuria_portal.correction_requests DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_portal.correction_requests ADD CHECK(resolved_by IS NULL OR resolved_by<>opened_by);
DROP FUNCTION medicuria_portal.patient_answer_alone_stamp();
CREATE OR REPLACE FUNCTION medicuria_portal.setting_change_alone_stamp() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE second_person boolean;
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=NULL;RETURN NEW;END IF;
 IF NEW.setting_key='m18.settingsSecondPerson' THEN NEW.single_person_allowed:=false;RETURN NEW;END IF;
 SELECT (s.value_json#>>'{}')::boolean INTO second_person FROM medicuria_portal.setting_changes s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id
  AND s.setting_key='m18.settingsSecondPerson' AND s.status='APPLIED' ORDER BY s.decided_at DESC,s.id LIMIT 1;
 NEW.single_person_allowed:=COALESCE(NOT second_person,false);
 RETURN NEW;
END $f$;
ALTER TABLE medicuria_portal.setting_changes DROP CONSTRAINT setting_changes_setting_key_check;
ALTER TABLE medicuria_portal.setting_changes ADD CONSTRAINT setting_changes_setting_key_check CHECK(setting_key IN
 ('m18.portalOpen','m18.resultsReleaseHours','m18.patientAppointmentRequests','m18.onePersonOpensAccount','m18.settingsSecondPerson'));
COMMIT;
