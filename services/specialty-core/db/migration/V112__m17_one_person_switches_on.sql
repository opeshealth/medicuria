-- MEDICURIA M17 V112: one person may switch on a specialty programme or a care pathway (hospital setting one_person_switches_on, YES as shipped).
-- A hospital with a single specialist could never switch one on: V101 asks for an approver other than the proposer. It is a set-up step, not access,
-- pay or leave granted to oneself. A hospital that wants a second person sets it to no; the permission m17:approve_config is needed either way.
-- The two checks of V101 stay and read the rule in force, which a trigger STAMPS on the row at each step; the application cannot choose the stamp.
-- A row approved before this migration has no stamp and keeps the check as it was.
-- Rollback: save the setting as no. Undo file: U112.
BEGIN;
-- Append-only: each change is a new version with its reason, author and command. No row: the default, yes.
CREATE TABLE medicuria_specialty.configuration_settings(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 setting_key varchar(40) NOT NULL CHECK(setting_key IN('one_person_switches_on')),
 version bigint NOT NULL CHECK(version>=1),
 value boolean NOT NULL,
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 changed_by uuid NOT NULL,command_id uuid NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,setting_key,version)
);
CREATE FUNCTION medicuria_specialty.configuration_setting_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE latest bigint;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'm17_configuration_setting_immutable' USING ERRCODE='23514';END IF;
 SELECT max(version) INTO latest FROM medicuria_specialty.configuration_settings
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND setting_key=NEW.setting_key;
 IF NEW.version<>coalesce(latest,0)+1 THEN RAISE EXCEPTION 'm17_configuration_setting_version_gap' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m17_configuration_setting_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_specialty.configuration_settings
 FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.configuration_setting_guard();
CREATE TRIGGER m17_configuration_setting_no_truncate BEFORE TRUNCATE ON medicuria_specialty.configuration_settings
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_specialty.configuration_setting_guard();
ALTER TABLE medicuria_specialty.configuration_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_specialty.configuration_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_specialty.configuration_settings FROM PUBLIC;
CREATE POLICY scope ON medicuria_specialty.configuration_settings USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK(cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT ON medicuria_specialty.configuration_settings TO medicuria_specialty_runtime;
REVOKE ALL ON FUNCTION medicuria_specialty.configuration_setting_guard() FROM PUBLIC;

-- The rule in force at this hospital: the newest version, else yes.
CREATE FUNCTION medicuria_specialty.one_person_switches_on(c uuid,f uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT COALESCE((SELECT s.value FROM medicuria_specialty.configuration_settings s WHERE s.cell_id=c AND s.facility_id=f
  AND s.setting_key='one_person_switches_on' ORDER BY s.version DESC LIMIT 1),true)
$f$;
REVOKE ALL ON FUNCTION medicuria_specialty.one_person_switches_on(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_specialty.one_person_switches_on(uuid,uuid) TO medicuria_specialty_runtime;

ALTER TABLE medicuria_specialty.package_activations ADD COLUMN single_person_allowed boolean;
ALTER TABLE medicuria_specialty.pathways ADD COLUMN single_person_allowed boolean;
-- One stamp per step (approve, suspend, retire): the setting may change in between. A new proposal has none.
CREATE FUNCTION medicuria_specialty.single_person_stamp() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=NULL;
 ELSIF NEW.status IS NOT DISTINCT FROM OLD.status AND NEW.approved_by IS NOT DISTINCT FROM OLD.approved_by THEN NEW.single_person_allowed:=OLD.single_person_allowed;
 ELSE NEW.single_person_allowed:=medicuria_specialty.one_person_switches_on(NEW.cell_id,NEW.facility_id);END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_specialty.single_person_stamp() FROM PUBLIC;
CREATE TRIGGER a_m17_single_person_stamp BEFORE INSERT OR UPDATE ON medicuria_specialty.package_activations
 FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.single_person_stamp();
CREATE TRIGGER a_m17_single_person_stamp BEFORE INSERT OR UPDATE ON medicuria_specialty.pathways
 FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.single_person_stamp();

-- The V101 checks have generated names: find each by what it says, and stop if it is not there exactly once.
DO $d$
DECLARE tbl text;names text[];
BEGIN
 FOREACH tbl IN ARRAY ARRAY['package_activations','pathways'] LOOP
  SELECT array_agg(conname::text) INTO names FROM pg_constraint WHERE conrelid=('medicuria_specialty.'||tbl)::regclass AND contype='c' AND position('approved_by <> proposed_by' IN pg_get_constraintdef(oid))>0;
  IF names IS NULL OR cardinality(names)<>1 THEN RAISE EXCEPTION 'expected one approver check on %, found %',tbl,names;END IF;
  EXECUTE format('ALTER TABLE medicuria_specialty.%I DROP CONSTRAINT %I',tbl,names[1]);
  EXECUTE format('ALTER TABLE medicuria_specialty.%I ADD CONSTRAINT %I CHECK(status=''PROPOSED'' OR (approved_by IS NOT NULL AND (approved_by<>proposed_by OR single_person_allowed IS TRUE)))',tbl,tbl||'_independent_approver');
 END LOOP;
END $d$;
-- The M39 cell write fence covers the new table as well (V103).
SELECT medicuria_specialty_fence.m39_attach_cell_write_fence();
COMMIT;
