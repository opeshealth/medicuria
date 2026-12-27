-- MEDICURIA V1574 (M18): whether another person releases a result to a patient, and answers a patient's correction request, is a hospital setting:
-- m18.resultsSecondPerson, yes as shipped (V110 always asked). No: the person who prepared it may decide it too, with the right to decide.
-- This setting protects the patient, so a change of it always takes two people, like m18.settingsSecondPerson.
-- The rule in force is stamped on the row at the decision and the check reads the stamp. The row names both steps. Accounts and family access are not touched.
-- No stored row changes. The earlier service keeps working: it refuses the same person in every case. Undo: U1574.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE medicuria_portal.setting_changes DROP CONSTRAINT setting_changes_setting_key_check;
ALTER TABLE medicuria_portal.setting_changes ADD CONSTRAINT setting_changes_setting_key_check CHECK(setting_key IN
 ('m18.portalOpen','m18.resultsReleaseHours','m18.patientAppointmentRequests','m18.onePersonOpensAccount','m18.settingsSecondPerson','m18.resultsSecondPerson'));
CREATE OR REPLACE FUNCTION medicuria_portal.setting_change_alone_stamp() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE second_person boolean;
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=NULL;RETURN NEW;END IF;
 IF NEW.setting_key IN('m18.settingsSecondPerson','m18.resultsSecondPerson') THEN NEW.single_person_allowed:=false;RETURN NEW;END IF;
 SELECT (s.value_json#>>'{}')::boolean INTO second_person FROM medicuria_portal.setting_changes s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id
  AND s.setting_key='m18.settingsSecondPerson' AND s.status='APPLIED' ORDER BY s.decided_at DESC,s.id LIMIT 1;
 NEW.single_person_allowed:=COALESCE(NOT second_person,false);
 RETURN NEW;
END $f$;
CREATE FUNCTION medicuria_portal.patient_answer_alone_stamp() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE second_person boolean;
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false;RETURN NEW;END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF to_jsonb(OLD)->>TG_ARGV[0] IS NULL AND to_jsonb(NEW)->>TG_ARGV[0] IS NOT NULL THEN
  SELECT (s.value_json#>>'{}')::boolean INTO second_person FROM medicuria_portal.setting_changes s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id
   AND s.setting_key='m18.resultsSecondPerson' AND s.status='APPLIED' ORDER BY s.decided_at DESC,s.id LIMIT 1;
  NEW.single_person_allowed:=COALESCE(NOT second_person,false);
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_portal.patient_answer_alone_stamp() FROM PUBLIC;
ALTER TABLE medicuria_portal.result_releases ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_portal.result_releases.single_person_allowed IS 'm18.resultsSecondPerson was off at the decision';
CREATE TRIGGER a_m18_answer_alone_stamp BEFORE INSERT OR UPDATE ON medicuria_portal.result_releases FOR EACH ROW EXECUTE FUNCTION medicuria_portal.patient_answer_alone_stamp('released_by');
DO $d$ DECLARE n text;BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid='medicuria_portal.result_releases'::regclass AND contype='c' AND position('released_by <> requested_by' IN pg_get_constraintdef(oid))>0;
 EXECUTE format('ALTER TABLE medicuria_portal.result_releases DROP CONSTRAINT %I',n);
END $d$;
ALTER TABLE medicuria_portal.result_releases ADD CONSTRAINT result_releases_other_person CHECK(released_by IS NULL OR released_by<>requested_by OR single_person_allowed);
ALTER TABLE medicuria_portal.correction_requests ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_portal.correction_requests.single_person_allowed IS 'm18.resultsSecondPerson was off at the decision';
CREATE TRIGGER a_m18_answer_alone_stamp BEFORE INSERT OR UPDATE ON medicuria_portal.correction_requests FOR EACH ROW EXECUTE FUNCTION medicuria_portal.patient_answer_alone_stamp('resolved_by');
DO $d$ DECLARE n text;BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid='medicuria_portal.correction_requests'::regclass AND contype='c' AND position('resolved_by <> opened_by' IN pg_get_constraintdef(oid))>0;
 EXECUTE format('ALTER TABLE medicuria_portal.correction_requests DROP CONSTRAINT %I',n);
END $d$;
ALTER TABLE medicuria_portal.correction_requests ADD CONSTRAINT correction_requests_other_person CHECK(resolved_by IS NULL OR resolved_by<>opened_by OR single_person_allowed);
COMMIT;
