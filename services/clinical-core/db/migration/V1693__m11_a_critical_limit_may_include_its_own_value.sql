-- MEDICURIA V1693 (M11, additive): a critical limit may include its own value.
-- Published lists write some limits as "2.5 or less" and "6.5 or more"; until now only a value beyond the limit raised the alert, so 6.5 itself stayed silent
-- unless the laboratory typed another number than the one in its source. Default false: every limit stored today keeps its meaning.
-- No limit is stored by this file. No new grant: the runtime role adds rows to this table and may not change these two columns (R090).
-- Apply with the service of the same release. Undo: db/undo/U1693.
BEGIN;
ALTER TABLE lab_config_versions
 ADD COLUMN includes_lower boolean NOT NULL DEFAULT false,
 ADD COLUMN includes_upper boolean NOT NULL DEFAULT false,
 ADD CONSTRAINT lab_config_includes_ck CHECK (NOT (includes_lower OR includes_upper) OR (config_kind = 'CRITICAL_LIMIT'
  AND (NOT includes_lower OR lower_bound IS NOT NULL) AND (NOT includes_upper OR upper_bound IS NOT NULL)));
CREATE FUNCTION lab_config_includes_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 RAISE EXCEPTION 'configuration content is immutable; propose a new version' USING ERRCODE = '23514';
END $guard$;
REVOKE ALL ON FUNCTION lab_config_includes_guard() FROM PUBLIC;
CREATE TRIGGER lab_config_includes_guard BEFORE UPDATE ON lab_config_versions FOR EACH ROW
 WHEN (NEW.includes_lower IS DISTINCT FROM OLD.includes_lower OR NEW.includes_upper IS DISTINCT FROM OLD.includes_upper)
 EXECUTE FUNCTION lab_config_includes_guard();
COMMIT;
