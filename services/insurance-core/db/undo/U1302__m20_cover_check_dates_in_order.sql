-- Undo of V1302, by a person. Nothing is lost: the trigger kept no data. The service of the same release still refuses the same dates.
BEGIN;
SET LOCAL lock_timeout='10s';
DROP TRIGGER m20_register_cover_dates ON medicuria_insurance.register_cases;
DROP FUNCTION medicuria_insurance.register_cover_dates_in_order();
COMMIT;
