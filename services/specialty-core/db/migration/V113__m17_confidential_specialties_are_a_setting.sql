-- MEDICURIA M17 V113 (additive): the specialties kept apart (confidential) are chosen on the settings page instead of at installation only.
--  * Append-only list of versions. IN_FORCE: the list that applies. ASKED: a wish that waits. No row: the list of the installation
--    (MEDICURIA_SPECIALTY_RESTRICTED_PACKAGES) applies, so nothing changes until somebody chooses.
--  * Keeping more apart applies at once. Taking a specialty off the list opens confidential records to more people, so it is no settings choice who decides:
--    one person asks, another person agrees, and the database refuses anything else.
-- The earlier service does not read this table. Undo: U113.
BEGIN;
CREATE TABLE medicuria_specialty.confidential_specialties(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK(version>=1),
 status varchar(10) NOT NULL CHECK(status IN('IN_FORCE','ASKED')),
 codes text NOT NULL CHECK(length(codes)<=1200 AND codes ~ '^([A-Z][A-Z0-9_]{1,63}(,[A-Z][A-Z0-9_]{1,63})*)?$'),
 -- The list that applied before, as the service read it; from the second version on the guard compares it with the rows.
 before_codes text NOT NULL,
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 changed_by uuid NOT NULL,command_id uuid NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,version)
);
CREATE FUNCTION medicuria_specialty.confidential_specialties_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE latest medicuria_specialty.confidential_specialties;in_force text;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'm17_confidential_specialties_immutable' USING ERRCODE='23514';END IF;
 SELECT * INTO latest FROM medicuria_specialty.confidential_specialties
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id ORDER BY version DESC LIMIT 1;
 IF NEW.version<>coalesce(latest.version,0)+1 THEN RAISE EXCEPTION 'm17_confidential_specialties_version_gap' USING ERRCODE='23514';END IF;
 SELECT codes INTO in_force FROM medicuria_specialty.confidential_specialties
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND status='IN_FORCE' ORDER BY version DESC LIMIT 1;
 in_force:=coalesce(in_force,latest.before_codes,NEW.before_codes);
 IF NEW.before_codes<>in_force THEN RAISE EXCEPTION 'm17_confidential_specialties_before_wrong' USING ERRCODE='23514';END IF;
 IF NEW.status='IN_FORCE' AND NOT string_to_array(in_force,',') <@ string_to_array(NEW.codes,',')
  AND (latest.status IS DISTINCT FROM 'ASKED' OR latest.codes<>NEW.codes OR latest.changed_by=NEW.changed_by) THEN
  RAISE EXCEPTION 'm17_confidential_specialties_second_person' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_specialty.confidential_specialties_guard() FROM PUBLIC;
CREATE TRIGGER m17_confidential_specialties_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_specialty.confidential_specialties
 FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.confidential_specialties_guard();
CREATE TRIGGER m17_confidential_specialties_no_truncate BEFORE TRUNCATE ON medicuria_specialty.confidential_specialties
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_specialty.confidential_specialties_guard();
ALTER TABLE medicuria_specialty.confidential_specialties ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_specialty.confidential_specialties FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_specialty.confidential_specialties FROM PUBLIC;
CREATE POLICY scope ON medicuria_specialty.confidential_specialties USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK(cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT ON medicuria_specialty.confidential_specialties TO medicuria_specialty_runtime;
-- The M39 cell write fence covers the new table as well (V103).
SELECT medicuria_specialty_fence.m39_attach_cell_write_fence();
COMMIT;
