-- MEDICURIA U1572 - takes V1572 back. Run by a person, never by the migrator, and only after the earlier portal-core runs again.
-- Not needed to ask for different people again: save the setting as no. When one person has opened an account, or the setting was changed, this file stops
-- and changes nothing, because the old check would refuse those rows and the history of the setting must not be lost.
-- The migrator's list (medicuria_migrator.applied) still names V1572 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_portal.accounts,medicuria_portal.setting_changes IN ACCESS EXCLUSIVE MODE;
-- With row-level security off, a login that may not see everything gets an error instead of a wrong "none".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_portal.accounts WHERE verified_by=inviter_id OR activated_by=verified_by)
  OR EXISTS(SELECT 1 FROM medicuria_portal.setting_changes WHERE setting_key='m18.onePersonOpensAccount') THEN
  RAISE EXCEPTION 'one person has opened an account, or the setting was changed: keep V1572'; END IF;
END $u$;
DROP TRIGGER a_m18_account_alone_stamp ON medicuria_portal.accounts;
DROP FUNCTION medicuria_portal.account_alone_stamp();
ALTER TABLE medicuria_portal.accounts DROP CONSTRAINT accounts_other_person_verifies,DROP CONSTRAINT accounts_other_person_opens,
 DROP COLUMN verify_alone_allowed,DROP COLUMN open_alone_allowed,
 ADD CONSTRAINT accounts_check CHECK(verified_by IS NULL OR verified_by<>inviter_id),
 ADD CONSTRAINT accounts_check1 CHECK(activated_by IS NULL OR activated_by<>verified_by);
ALTER TABLE medicuria_portal.setting_changes DROP CONSTRAINT setting_changes_setting_key_check,
 ADD CONSTRAINT setting_changes_setting_key_check CHECK(setting_key IN ('m18.portalOpen','m18.resultsReleaseHours','m18.patientAppointmentRequests'));
COMMIT;
