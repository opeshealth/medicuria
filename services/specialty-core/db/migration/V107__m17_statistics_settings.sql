-- MEDICURIA M17 V107 (additive): the hospital's own statistics settings for specialty care. Append-only: each change is a new version with its
-- reason, author and command; the newest version is in force; nothing is shipped, so with no row the figure that needs the setting stays
-- "needs hospital definition".
-- antenatal_contact_purpose_codes: JSON array of the follow-up purpose codes the hospital counts as antenatal contacts, e.g. ["ANC_VISIT"].
BEGIN;
CREATE TABLE medicuria_specialty.statistics_settings(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 setting_key varchar(40) NOT NULL CHECK(setting_key IN('antenatal_contact_purpose_codes')),
 version bigint NOT NULL CHECK(version>=1),
 value jsonb NOT NULL CHECK(jsonb_typeof(value)='array' AND octet_length(value::text)<=8192),
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 changed_by uuid NOT NULL,command_id uuid NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,setting_key,version),
 UNIQUE(cell_id,facility_id,changed_by,command_id)
);

-- Versions follow one another without gaps, and a written version is never changed or removed.
CREATE FUNCTION medicuria_specialty.statistics_setting_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE latest bigint;
BEGIN
 IF TG_OP<>'INSERT' THEN
  RAISE EXCEPTION 'm17_statistics_setting_immutable' USING ERRCODE='23514';
 END IF;
 SELECT max(version) INTO latest FROM medicuria_specialty.statistics_settings
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND setting_key=NEW.setting_key;
 IF NEW.version<>coalesce(latest,0)+1 THEN
  RAISE EXCEPTION 'm17_statistics_setting_version_gap' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m17_statistics_setting_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_specialty.statistics_settings
 FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.statistics_setting_guard();
CREATE TRIGGER m17_statistics_setting_no_truncate BEFORE TRUNCATE ON medicuria_specialty.statistics_settings
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_specialty.statistics_setting_guard();

ALTER TABLE medicuria_specialty.statistics_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_specialty.statistics_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_specialty.statistics_settings FROM PUBLIC;
CREATE POLICY scope ON medicuria_specialty.statistics_settings USING
 (cell_id::text=current_setting('medicuria.cell',true)
  AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK(cell_id::text=current_setting('medicuria.cell',true)
  AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT ON medicuria_specialty.statistics_settings TO medicuria_specialty_runtime;
REVOKE ALL ON FUNCTION medicuria_specialty.statistics_setting_guard() FROM PUBLIC,medicuria_specialty_runtime;
-- The M39 cell write fence covers the new table as well (V103), and no table of the schema may stay outside it.
SELECT medicuria_specialty_fence.m39_attach_cell_write_fence();
DO $coverage$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_specialty_fence.m39_unfenced_tables()) THEN RAISE EXCEPTION 'm17_statistics_fence_incomplete'; END IF;
END $coverage$;
COMMIT;
