-- MEDICURIA U1575 - takes V1575 back. Run by a person, never by the migrator, and only after the earlier portal-core runs again.
-- Not needed to ask for two people again: save the setting as yes. It stops, and changes nothing, when one person decided an access alone or the setting
-- was changed. Who reopened an account stays in the audit. Remove V1575 from the migrator's list (medicuria_migrator.applied) by hand afterwards.
BEGIN;
SET LOCAL lock_timeout='10s';
LOCK TABLE medicuria_portal.setting_changes,medicuria_portal.accounts,medicuria_portal.proxy_grants IN ACCESS EXCLUSIVE MODE;
-- With row-level security off, a login that may not see everything gets an error instead of a wrong "none".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_portal.setting_changes WHERE setting_key='m18.accessSecondPerson')
  OR EXISTS(SELECT 1 FROM medicuria_portal.accounts WHERE reinstated_by=reinstated_after)
  OR EXISTS(SELECT 1 FROM medicuria_portal.proxy_grants WHERE verified_by=creator_id OR activated_by=creator_id OR activated_by=verified_by) THEN
  RAISE EXCEPTION 'one person has decided an access, or the setting was changed: keep V1575'; END IF;
END $u$;
DROP TRIGGER a_m18_account_reinstate_stamp ON medicuria_portal.accounts;
DROP FUNCTION medicuria_portal.account_reinstate_stamp();
ALTER TABLE medicuria_portal.accounts DROP CONSTRAINT accounts_other_person_reinstates,
 DROP COLUMN reinstated_by,DROP COLUMN reinstated_after,DROP COLUMN reinstate_single_person_allowed,DROP COLUMN reinstate_not_own;
DROP TRIGGER a_m18_grant_alone_stamp ON medicuria_portal.proxy_grants;
DROP FUNCTION medicuria_portal.grant_alone_stamp();
ALTER TABLE medicuria_portal.proxy_grants DROP CONSTRAINT proxy_grants_other_person_verifies,DROP CONSTRAINT proxy_grants_other_person_activates,
 DROP COLUMN verify_single_person_allowed,DROP COLUMN verify_not_own,DROP COLUMN activate_single_person_allowed,DROP COLUMN activate_not_own,
 ADD CONSTRAINT proxy_grants_check1 CHECK(verified_by IS NULL OR verified_by<>creator_id),
 ADD CONSTRAINT proxy_grants_check2 CHECK(activated_by IS NULL OR (activated_by<>verified_by AND activated_by<>creator_id));
DROP FUNCTION medicuria_portal.one_person_decides_access(uuid,uuid);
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
ALTER TABLE medicuria_portal.setting_changes DROP CONSTRAINT setting_changes_setting_key_check;
ALTER TABLE medicuria_portal.setting_changes ADD CONSTRAINT setting_changes_setting_key_check CHECK(setting_key IN
 ('m18.portalOpen','m18.resultsReleaseHours','m18.patientAppointmentRequests','m18.onePersonOpensAccount','m18.settingsSecondPerson','m18.resultsSecondPerson'));
COMMIT;
