-- MEDICURIA V1573 (M18): whether a change of a patient portal setting needs a second person is a hospital setting, m18.settingsSecondPerson, yes as shipped.
-- This replaces the remark in V319 that no setting can turn its second person off: since this file one can (decision of the owner, December 2026: every such
-- check is a setting). V319 itself is applied and is not edited.
-- V319 always asked for a second person. That stays the rule until the hospital says otherwise. When it does, the person who asks may also approve, if
-- they hold the right to approve; the row names them both times and keeps the reason.
-- Never by one person, whatever the setting says: a change of m18.settingsSecondPerson itself, so nobody frees themselves from the check.
-- The check of V319 stays and reads the rule in force, which a trigger STAMPS on the row when it is decided: the approved change of the hospital, and
-- without one the shipped rule, two people. What the service sends in single_person_allowed is never read, so a forged value opens nothing. Rows decided before keep the check as it was. Accounts, family access and releases are not touched.
-- Rollback: save the setting as yes. Undo file: U1573.
BEGIN;
ALTER TABLE medicuria_portal.setting_changes DROP CONSTRAINT setting_changes_setting_key_check;
ALTER TABLE medicuria_portal.setting_changes ADD CONSTRAINT setting_changes_setting_key_check CHECK(setting_key IN
 ('m18.portalOpen','m18.resultsReleaseHours','m18.patientAppointmentRequests','m18.onePersonOpensAccount','m18.settingsSecondPerson'));

ALTER TABLE medicuria_portal.setting_changes ADD COLUMN single_person_allowed boolean;
CREATE FUNCTION medicuria_portal.setting_change_alone_stamp() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE second_person boolean;
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=NULL;RETURN NEW;END IF;
 IF NEW.setting_key='m18.settingsSecondPerson' THEN NEW.single_person_allowed:=false;RETURN NEW;END IF;
 SELECT (s.value_json#>>'{}')::boolean INTO second_person FROM medicuria_portal.setting_changes s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id
  AND s.setting_key='m18.settingsSecondPerson' AND s.status='APPLIED' ORDER BY s.decided_at DESC,s.id LIMIT 1;
 NEW.single_person_allowed:=COALESCE(NOT second_person,false);
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_portal.setting_change_alone_stamp() FROM PUBLIC;
CREATE TRIGGER a_m18_setting_change_alone_stamp BEFORE INSERT OR UPDATE ON medicuria_portal.setting_changes
 FOR EACH ROW EXECUTE FUNCTION medicuria_portal.setting_change_alone_stamp();

-- The V319 check has a generated name: find it by what it says, and stop if it is not there exactly once.
DO $d$
DECLARE names text[];
BEGIN
 SELECT array_agg(conname::text) INTO names FROM pg_constraint WHERE conrelid='medicuria_portal.setting_changes'::regclass AND contype='c'
  AND position('decided_by <> requested_by' IN pg_get_constraintdef(oid))>0;
 IF names IS NULL OR cardinality(names)<>1 THEN RAISE EXCEPTION 'expected one second-person check on setting_changes, found %',names;END IF;
 EXECUTE format('ALTER TABLE medicuria_portal.setting_changes DROP CONSTRAINT %I',names[1]);
END $d$;
ALTER TABLE medicuria_portal.setting_changes ADD CONSTRAINT setting_changes_other_person_decides
 CHECK(decided_by IS NULL OR decided_by<>requested_by OR single_person_allowed IS TRUE);
COMMIT;
