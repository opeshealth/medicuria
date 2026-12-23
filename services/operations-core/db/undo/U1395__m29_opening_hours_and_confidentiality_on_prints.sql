-- MEDICURIA U1395 - takes V1395 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- With one hospital value in the three columns this file stops and changes nothing. The earlier service does not need the undo.
-- The migrator's list (medicuria_migrator.applied) still names V1395 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_operations.facility_profile_versions IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.facility_profile_versions WHERE opening_hours IS NOT NULL OR confidentiality_line IS NOT NULL OR NOT seal_watermark) THEN
  RAISE EXCEPTION 'the hospital has set these values: keep V1395';
 END IF;
END $u$;
ALTER TABLE medicuria_operations.facility_profile_versions DROP COLUMN opening_hours, DROP COLUMN confidentiality_line, DROP COLUMN seal_watermark;
COMMIT;
