-- MEDICURIA U113 - takes V113 back. Run by a person, never by the migrator, and only after the earlier specialty-core runs again.
-- It stops and changes nothing once a hospital has chosen a list: the earlier service knows only the list of the installation, so confidential records could
-- open. Put the chosen list in MEDICURIA_SPECIALTY_RESTRICTED_PACKAGES first and keep V113; its table does no harm there.
-- The migrator's list (medicuria_migrator.applied) still names V113 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_specialty.confidential_specialties IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_specialty.confidential_specialties) THEN RAISE EXCEPTION 'a hospital has chosen its confidential specialties: keep V113'; END IF;
END $u$;
DROP TABLE medicuria_specialty.confidential_specialties;
DROP FUNCTION medicuria_specialty.confidential_specialties_guard();
COMMIT;
