-- MEDICURIA V523 - M11 laboratory: the drawn Test Catalog details of a TEST revision (6-laboratory.html, 17 December 2026): the laboratory section,
-- the time until the result is ready, the container, the volume and how to collect. Additive and authority-free like V090-V143 (the runtime role
-- already holds table-level SELECT and INSERT on lab_config_versions; nothing here widens a grant).
--
-- NO CLINICAL CONTENT: no row is inserted or changed, no default is supplied. The values are entered by a proposer citing a source and are activated by a
-- DIFFERENT person like every other laboratory configuration; a revision that leaves them out stays valid (they are NULL, the screen shows a dash).
-- The price is NOT stored here: the drawing reads it from billing.
--
-- Shape: only a TEST revision may carry them, and like the rest of the revision they are immutable once proposed (a change is a new version).

ALTER TABLE lab_config_versions
 ADD COLUMN section_code text,
 ADD COLUMN ready_in_minutes integer,
 ADD COLUMN container_text text,
 ADD COLUMN volume_ml numeric,
 ADD COLUMN collection_note text;

ALTER TABLE lab_config_versions
 ADD CONSTRAINT lab_config_section_code_shape CHECK (section_code IS NULL OR section_code ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$'),
 ADD CONSTRAINT lab_config_ready_in_shape CHECK (ready_in_minutes IS NULL OR ready_in_minutes BETWEEN 1 AND 525600),
 ADD CONSTRAINT lab_config_container_shape CHECK (container_text IS NULL OR length(btrim(container_text)) BETWEEN 1 AND 80),
 ADD CONSTRAINT lab_config_volume_shape CHECK (volume_ml IS NULL OR (volume_ml > 0 AND volume_ml <= 1000)),
 ADD CONSTRAINT lab_config_collection_note_shape CHECK (collection_note IS NULL OR length(btrim(collection_note)) BETWEEN 1 AND 500),
 ADD CONSTRAINT lab_config_catalogue_details_test_only CHECK (config_kind = 'TEST'
  OR (section_code IS NULL AND ready_in_minutes IS NULL AND container_text IS NULL AND volume_ml IS NULL AND collection_note IS NULL));

CREATE FUNCTION lab_config_catalogue_details_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF ROW(NEW.section_code,NEW.ready_in_minutes,NEW.container_text,NEW.volume_ml,NEW.collection_note)
    IS DISTINCT FROM
    ROW(OLD.section_code,OLD.ready_in_minutes,OLD.container_text,OLD.volume_ml,OLD.collection_note) THEN
  RAISE EXCEPTION 'catalogue details are immutable; propose a new version' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER lab_config_catalogue_details_guard BEFORE UPDATE ON lab_config_versions
 FOR EACH ROW EXECUTE FUNCTION lab_config_catalogue_details_guard();
