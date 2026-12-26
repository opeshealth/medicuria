-- MEDICURIA V1572 (M18): one records officer may open a patient's portal account (hospital setting m18.onePersonOpensAccount, yes as shipped).
-- V110 asked for three different people: one invites, one checks the identity, one opens. A hospital with one or two records officers could never open
-- an account. What stays: the three steps, each with its person, time and audit row, and the reference of the identity check, without which nothing
-- opens. A hospital that wants different people sets the setting to no.
-- The checks of V110 stay and read the rule in force, which a trigger STAMPS on the row at each step: the approved change of the hospital decides.
-- Without one, the installation value the service sends counts, and nothing sent means no. Accounts checked before this step have no stamp and keep the
-- check as it was. Family access, releases and corrections are not touched. Rollback: save the setting as no. Undo file: U1572.
BEGIN;
-- The setting is kept like the other portal settings (V319): asked for by one person, approved by another.
DO $d$
DECLARE names text[];
BEGIN
 SELECT array_agg(conname::text) INTO names FROM pg_constraint WHERE conrelid='medicuria_portal.setting_changes'::regclass AND contype='c'
  AND position('m18.portalOpen' IN pg_get_constraintdef(oid))>0;
 IF names IS NULL OR cardinality(names)<>1 THEN RAISE EXCEPTION 'expected one check on the setting names, found %',names;END IF;
 EXECUTE format('ALTER TABLE medicuria_portal.setting_changes DROP CONSTRAINT %I',names[1]);
END $d$;
ALTER TABLE medicuria_portal.setting_changes ADD CONSTRAINT setting_changes_setting_key_check CHECK(setting_key IN
 ('m18.portalOpen','m18.resultsReleaseHours','m18.patientAppointmentRequests','m18.onePersonOpensAccount'));

-- One stamp per step, because the setting may change between the identity check and the opening.
ALTER TABLE medicuria_portal.accounts ADD COLUMN verify_alone_allowed boolean,ADD COLUMN open_alone_allowed boolean;
CREATE FUNCTION medicuria_portal.account_alone_stamp() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE decided boolean;
BEGIN
 IF TG_OP='INSERT' THEN NEW.verify_alone_allowed:=NULL;NEW.open_alone_allowed:=NULL;RETURN NEW;END IF;
 SELECT (s.value_json#>>'{}')::boolean INTO decided FROM medicuria_portal.setting_changes s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id
  AND s.setting_key='m18.onePersonOpensAccount' AND s.status='APPLIED' ORDER BY s.decided_at DESC,s.id LIMIT 1;
 IF NEW.verified_by IS NOT DISTINCT FROM OLD.verified_by THEN NEW.verify_alone_allowed:=OLD.verify_alone_allowed;
 ELSE NEW.verify_alone_allowed:=COALESCE(decided,NEW.verify_alone_allowed,false);END IF;
 IF NEW.activated_by IS NOT DISTINCT FROM OLD.activated_by THEN NEW.open_alone_allowed:=OLD.open_alone_allowed;
 ELSE NEW.open_alone_allowed:=COALESCE(decided,NEW.open_alone_allowed,false);END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_portal.account_alone_stamp() FROM PUBLIC;
CREATE TRIGGER a_m18_account_alone_stamp BEFORE INSERT OR UPDATE ON medicuria_portal.accounts
 FOR EACH ROW EXECUTE FUNCTION medicuria_portal.account_alone_stamp();

-- The V110 checks have generated names: find each by what it says, and stop if it is not there exactly once.
DO $d$
DECLARE pair text[];names text[];
BEGIN
 FOREACH pair SLICE 1 IN ARRAY ARRAY[['verified_by <> inviter_id','accounts_other_person_verifies'],['activated_by <> verified_by','accounts_other_person_opens']] LOOP
  SELECT array_agg(conname::text) INTO names FROM pg_constraint WHERE conrelid='medicuria_portal.accounts'::regclass AND contype='c'
   AND position(pair[1] IN pg_get_constraintdef(oid))>0;
  IF names IS NULL OR cardinality(names)<>1 THEN RAISE EXCEPTION 'expected one check "%" on accounts, found %',pair[1],names;END IF;
  EXECUTE format('ALTER TABLE medicuria_portal.accounts DROP CONSTRAINT %I',names[1]);
 END LOOP;
END $d$;
ALTER TABLE medicuria_portal.accounts
 ADD CONSTRAINT accounts_other_person_verifies CHECK(verified_by IS NULL OR verified_by<>inviter_id OR verify_alone_allowed IS TRUE),
 ADD CONSTRAINT accounts_other_person_opens CHECK(activated_by IS NULL OR activated_by<>verified_by OR open_alone_allowed IS TRUE);
COMMIT;
