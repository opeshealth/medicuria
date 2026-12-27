-- MEDICURIA U1731 (operations-core) - takes V1731 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Afterwards another person decides in every case again. Lost: the stamps; the records and their audit records stay.
-- NOT VALID: finished records one person decided while the setting allowed it are kept as they are; every new or changed row is checked.
-- The migrator's list (medicuria_migrator.applied) still names V1731 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
DROP TRIGGER a_m21_both_signatures_rule ON medicuria_operations.m21_approval_stamps;
DROP FUNCTION medicuria_operations.m21_both_signatures_rule();
ALTER TABLE medicuria_operations.m21_approval_stamps
 DROP CONSTRAINT m21_two_signatures_above,
 ADD CONSTRAINT m21_two_signatures_above CHECK(threshold_minor=0 OR amount_minor<=threshold_minor OR (first_signer IS NOT NULL AND first_signer<>approver)) NOT VALID;
ALTER TABLE medicuria_operations.m21_approval_stamps DROP COLUMN single_person_allowed;
COMMIT;
