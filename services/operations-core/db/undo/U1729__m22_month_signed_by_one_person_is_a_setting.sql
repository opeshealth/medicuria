-- MEDICURIA U1729 (operations-core) - takes V1729 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Afterwards another person decides in every case again. Lost: the stamps; the records and their audit records stay.
-- NOT VALID: finished records one person decided while the setting allowed it are kept as they are; every new or changed row is checked.
-- The migrator's list (medicuria_migrator.applied) still names V1729 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
DROP TRIGGER a_stock_month_person_rule ON medicuria_operations.stock_periods;
DROP FUNCTION medicuria_operations.stock_month_person_rule();
ALTER TABLE medicuria_operations.stock_periods
 DROP CONSTRAINT stock_periods_signed_by_other,
 ADD CONSTRAINT stock_periods_check1 CHECK(signed_by IS NULL OR signed_by<>closed_by) NOT VALID;
ALTER TABLE medicuria_operations.stock_periods
 DROP COLUMN sign_single_person_allowed;
COMMIT;
