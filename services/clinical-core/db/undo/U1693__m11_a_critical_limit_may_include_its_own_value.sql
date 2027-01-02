-- MEDICURIA U1693 - takes V1693 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It stops when a limit that includes its own value was stored: the earlier service would read it as "beyond" and stay silent at the value itself.
-- The migrator's list (medicuria_migrator.applied) still names V1693 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE lab_config_versions IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM lab_config_versions WHERE includes_lower OR includes_upper) THEN RAISE EXCEPTION 'a critical limit includes its own value: keep V1693'; END IF;
END $u$;
DROP TRIGGER lab_config_includes_guard ON lab_config_versions;
DROP FUNCTION lab_config_includes_guard();
ALTER TABLE lab_config_versions DROP CONSTRAINT lab_config_includes_ck, DROP COLUMN includes_lower, DROP COLUMN includes_upper;
COMMIT;
