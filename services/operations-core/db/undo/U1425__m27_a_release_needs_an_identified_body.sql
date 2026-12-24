-- MEDICURIA U1425 (operations-core) - takes V1425 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- The name and proof of an identified body must not be lost: with one of them stored this file stops and changes nothing.
-- The migrator's list (medicuria_migrator.applied) still names V1425 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_operations.mortuary_register_records IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.mortuary_register_records WHERE identified_name IS NOT NULL) THEN RAISE EXCEPTION 'identified bodies are recorded with their name: keep V1425'; END IF;
END $u$;
DROP TRIGGER mortuary_register_identity_rule ON medicuria_operations.mortuary_register_records;
DROP FUNCTION medicuria_operations.mortuary_register_identity_rule();
ALTER TABLE medicuria_operations.mortuary_register_records DROP CONSTRAINT mortuary_register_identity_kept, DROP COLUMN identified_name, DROP COLUMN identity_evidence;
COMMIT;
