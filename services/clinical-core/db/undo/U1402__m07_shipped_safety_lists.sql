-- MEDICURIA U1402 - takes V1402 and R1402 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It stops when something was recorded under the shipped list: the earlier service cannot explain that version.
-- The migrator's list (medicuria_migrator.applied) still names V1402 and R1402 afterwards: remove those two lines by hand, or it will not apply them again.
BEGIN;
LOCK TABLE safety_revision_log IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM safety_revision_log WHERE registry_version = 1000000) THEN
  RAISE EXCEPTION 'allergies or prescriptions were recorded under the shipped list: keep V1402';
 END IF;
END $u$;
CREATE OR REPLACE FUNCTION safety_revision_log_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE i text;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'the safety revision log is append-only' USING ERRCODE = '23514'; END IF;
 IF NOT EXISTS (SELECT 1 FROM patient_safety_state s WHERE s.tenant_id = NEW.tenant_id AND s.patient_id = NEW.patient_id AND s.safety_revision = NEW.safety_revision
                AND s.last_writer_module = NEW.writer_module AND s.last_writer_command_id = NEW.command_id) THEN
  RAISE EXCEPTION 'a revision-log row is only written together with the revision it describes' USING ERRCODE = '23514';
 END IF;
 FOREACH i IN ARRAY NEW.registry_input_ids LOOP
  IF NOT EXISTS (SELECT 1 FROM safety_governed_config g WHERE g.tenant_id = NEW.tenant_id AND g.config_kind = 'SAFETY_INPUT_REGISTRY'
                 AND g.config_version = NEW.registry_version AND g.status = 'ACTIVE'
                 AND g.payload -> 'inputs' @> jsonb_build_array(jsonb_build_object('inputId', i, 'sourceModule', NEW.writer_module))) THEN
   RAISE EXCEPTION 'input % is not registered for module % in the active registry version', i, NEW.writer_module USING ERRCODE = '23514';
  END IF;
 END LOOP;
 RETURN NEW;
END
$guard$;
DROP FUNCTION safety_shipped_config(text);
COMMIT;
