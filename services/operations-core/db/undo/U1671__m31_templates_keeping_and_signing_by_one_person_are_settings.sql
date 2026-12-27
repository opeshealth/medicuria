-- MEDICURIA U1671 (operations-core) - takes V1671 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops when one person did both steps on a row: the earlier rules refuse such a row. Afterwards templates, keeping periods and signing settings always need another person again.
-- Lost: the stamps; the audit records stay.
-- The migrator's list (medicuria_migrator.applied) still names V1671 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_operations.items,medicuria_operations.document_retention_catalogue,medicuria_operations.m31_signing_settings_decisions IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.document_retention_catalogue WHERE activated_by=created_by) OR EXISTS(SELECT 1 FROM medicuria_operations.m31_signing_settings_decisions WHERE decided_by=proposed_by)
  THEN RAISE EXCEPTION 'one person wrote and decided: keep V1671'; END IF;
END $u$;
DROP TRIGGER a_m31_item_person_new ON medicuria_operations.items;
DROP TRIGGER a_m31_item_person_rule ON medicuria_operations.items;
DROP TRIGGER a_m31_retention_person_rule ON medicuria_operations.document_retention_catalogue;
DROP TRIGGER a_m31_signing_settings_person_rule ON medicuria_operations.m31_signing_settings_decisions;
DROP FUNCTION medicuria_operations.m31_item_person_rule();
DROP FUNCTION medicuria_operations.m31_person_rule();
ALTER TABLE medicuria_operations.document_retention_catalogue DROP CONSTRAINT retention_maker_checker;
ALTER TABLE medicuria_operations.document_retention_catalogue ADD CONSTRAINT retention_maker_checker CHECK(activated_by<>created_by),DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_operations.m31_signing_settings_decisions DROP CONSTRAINT m31_settings_second_person;
ALTER TABLE medicuria_operations.m31_signing_settings_decisions ADD CONSTRAINT m31_settings_second_person CHECK(decided_by<>proposed_by),DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_operations.items DROP COLUMN single_person_allowed;
COMMIT;
