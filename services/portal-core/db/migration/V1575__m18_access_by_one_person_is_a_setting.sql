-- MEDICURIA V1575 (M18): whether another person decides an access to a patient's record is a hospital setting, m18.accessSecondPerson, yes as shipped.
-- It covers the reopening of a suspended account and family access (the check of the proof and the putting in force). As shipped nothing changes.
-- When the hospital says no, one person may do both steps, with the rights for each. A change of this setting always takes two people.
-- Whatever the setting says, nobody decides an access for themselves:
--  * a person whose own number is the patient, the account or the holder of the account is refused;
--  * staff numbers and patient numbers are not linked in Medicuria, so whoever decides alone also states that the access is not their own.
--    Without that statement on the row the database refuses one person. The statement is kept.
-- The rule in force is STAMPED on the row at each step from the approved change of the hospital, and without one it is two people. What the service sends
-- as the rule is never read. Rows decided before keep the check as it was. Results and corrections have their own setting (V1574).
-- The reopening was checked by the service only: from here the database checks it too, so the row must name who reopens. Apply this file together with
-- the new portal-core: the earlier service opens, suspends and closes accounts as before, but cannot reopen a suspended one. Undo file: U1575.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE medicuria_portal.setting_changes DROP CONSTRAINT setting_changes_setting_key_check;
ALTER TABLE medicuria_portal.setting_changes ADD CONSTRAINT setting_changes_setting_key_check CHECK(setting_key IN
 ('m18.portalOpen','m18.resultsReleaseHours','m18.patientAppointmentRequests','m18.onePersonOpensAccount','m18.settingsSecondPerson','m18.resultsSecondPerson','m18.accessSecondPerson'));
CREATE OR REPLACE FUNCTION medicuria_portal.setting_change_alone_stamp() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE second_person boolean;
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=NULL;RETURN NEW;END IF;
 IF NEW.setting_key IN('m18.settingsSecondPerson','m18.resultsSecondPerson','m18.accessSecondPerson') THEN NEW.single_person_allowed:=false;RETURN NEW;END IF;
 SELECT (s.value_json#>>'{}')::boolean INTO second_person FROM medicuria_portal.setting_changes s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id
  AND s.setting_key='m18.settingsSecondPerson' AND s.status='APPLIED' ORDER BY s.decided_at DESC,s.id LIMIT 1;
 NEW.single_person_allowed:=COALESCE(NOT second_person,false);
 RETURN NEW;
END $f$;

CREATE FUNCTION medicuria_portal.one_person_decides_access(cell uuid,facility uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT COALESCE((SELECT NOT (s.value_json#>>'{}')::boolean FROM medicuria_portal.setting_changes s WHERE s.cell_id=cell AND s.facility_id=facility
  AND s.setting_key='m18.accessSecondPerson' AND s.status='APPLIED' ORDER BY s.decided_at DESC,s.id LIMIT 1),false)
$f$;
REVOKE ALL ON FUNCTION medicuria_portal.one_person_decides_access(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_portal.one_person_decides_access(uuid,uuid) TO medicuria_portal_runtime;

-- Reopening a suspended account.
ALTER TABLE medicuria_portal.accounts ADD COLUMN reinstated_by uuid,ADD COLUMN reinstated_after uuid,
 ADD COLUMN reinstate_single_person_allowed boolean,ADD COLUMN reinstate_not_own boolean;
COMMENT ON COLUMN medicuria_portal.accounts.reinstated_after IS 'who had suspended the account, stamped when it is reopened';
COMMENT ON COLUMN medicuria_portal.accounts.reinstate_not_own IS 'the person who reopened stated that the account is not their own';
CREATE FUNCTION medicuria_portal.account_reinstate_stamp() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.reinstated_by:=NULL;NEW.reinstated_after:=NULL;NEW.reinstate_single_person_allowed:=NULL;NEW.reinstate_not_own:=NULL;RETURN NEW;END IF;
 IF OLD.status='SUSPENDED' AND NEW.status='ACTIVE' THEN
  IF NEW.reinstated_by IS NULL THEN RAISE EXCEPTION 'portal_reinstate_person_missing' USING ERRCODE='23514';END IF;
  IF NEW.reinstated_by IN (NEW.id,NEW.subject_ref) THEN RAISE EXCEPTION 'portal_own_access_denied' USING ERRCODE='23514';END IF;
  NEW.reinstated_after:=OLD.suspended_by;
  NEW.reinstate_single_person_allowed:=medicuria_portal.one_person_decides_access(NEW.cell_id,NEW.facility_id);
 ELSE
  NEW.reinstated_by:=OLD.reinstated_by;NEW.reinstated_after:=OLD.reinstated_after;
  NEW.reinstate_single_person_allowed:=OLD.reinstate_single_person_allowed;NEW.reinstate_not_own:=OLD.reinstate_not_own;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_portal.account_reinstate_stamp() FROM PUBLIC;
CREATE TRIGGER a_m18_account_reinstate_stamp BEFORE INSERT OR UPDATE ON medicuria_portal.accounts
 FOR EACH ROW EXECUTE FUNCTION medicuria_portal.account_reinstate_stamp();
ALTER TABLE medicuria_portal.accounts ADD CONSTRAINT accounts_other_person_reinstates
 CHECK(reinstated_by IS NULL OR reinstated_by<>reinstated_after OR (reinstate_single_person_allowed IS TRUE AND reinstate_not_own IS TRUE));

-- Family access: one stamp per step, because the setting may change between them.
ALTER TABLE medicuria_portal.proxy_grants ADD COLUMN verify_single_person_allowed boolean,ADD COLUMN verify_not_own boolean,
 ADD COLUMN activate_single_person_allowed boolean,ADD COLUMN activate_not_own boolean;
COMMENT ON COLUMN medicuria_portal.proxy_grants.verify_not_own IS 'the person who checked stated that the access is not their own';
COMMENT ON COLUMN medicuria_portal.proxy_grants.activate_not_own IS 'the person who put it in force stated that the access is not their own';
CREATE FUNCTION medicuria_portal.grant_alone_stamp() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE alone boolean;holder uuid;who uuid;
BEGIN
 IF TG_OP='INSERT' THEN NEW.verify_single_person_allowed:=NULL;NEW.verify_not_own:=NULL;NEW.activate_single_person_allowed:=NULL;NEW.activate_not_own:=NULL;RETURN NEW;END IF;
 alone:=medicuria_portal.one_person_decides_access(NEW.cell_id,NEW.facility_id);
 SELECT a.subject_ref INTO holder FROM medicuria_portal.accounts a WHERE a.cell_id=NEW.cell_id AND a.facility_id=NEW.facility_id AND a.id=NEW.proxy_account_id;
 IF NEW.verified_by IS NOT DISTINCT FROM OLD.verified_by THEN NEW.verify_single_person_allowed:=OLD.verify_single_person_allowed;NEW.verify_not_own:=OLD.verify_not_own;
 ELSE NEW.verify_single_person_allowed:=alone;who:=NEW.verified_by;END IF;
 IF NEW.activated_by IS NOT DISTINCT FROM OLD.activated_by THEN NEW.activate_single_person_allowed:=OLD.activate_single_person_allowed;NEW.activate_not_own:=OLD.activate_not_own;
 ELSE NEW.activate_single_person_allowed:=alone;who:=NEW.activated_by;END IF;
 IF who IN (NEW.subject_ref,NEW.proxy_account_id,holder) THEN RAISE EXCEPTION 'portal_own_access_denied' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_portal.grant_alone_stamp() FROM PUBLIC;
CREATE TRIGGER a_m18_grant_alone_stamp BEFORE INSERT OR UPDATE ON medicuria_portal.proxy_grants
 FOR EACH ROW EXECUTE FUNCTION medicuria_portal.grant_alone_stamp();
-- The V110 checks have generated names: find each by what it says, and stop if it is not there exactly once.
DO $d$
DECLARE said text;n text;
BEGIN
 FOREACH said IN ARRAY ARRAY['verified_by <> creator_id','activated_by <> creator_id'] LOOP
  SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid='medicuria_portal.proxy_grants'::regclass AND contype='c' AND position(said IN pg_get_constraintdef(oid))>0;
  EXECUTE format('ALTER TABLE medicuria_portal.proxy_grants DROP CONSTRAINT %I',n);
 END LOOP;
END $d$;
ALTER TABLE medicuria_portal.proxy_grants
 ADD CONSTRAINT proxy_grants_other_person_verifies CHECK(verified_by IS NULL OR verified_by<>creator_id OR (verify_single_person_allowed IS TRUE AND verify_not_own IS TRUE)),
 ADD CONSTRAINT proxy_grants_other_person_activates CHECK(activated_by IS NULL
  OR ((activated_by<>verified_by OR (activate_single_person_allowed IS TRUE AND activate_not_own IS TRUE))
  AND (activated_by<>creator_id OR (activate_single_person_allowed IS TRUE AND activate_not_own IS TRUE))));
COMMIT;
