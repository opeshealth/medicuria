-- MEDICURIA V1397 - M04: a night release carries the rule it was given under (owner decision, 23 December 2026).
-- The switch and the two hours are settings of billing (M19). Billing sends the hour at the hospital and the two limits only while the switch is on; the
-- ward stamps them on discharge_payment_checks, and the database refuses a NIGHT_RELEASE without them or outside them. So a hospital that switched
-- the rule off, or a request by day, cannot free the bed this way, whatever the service does.
-- NOT VALID: night releases recorded before this file keep their row without hours; every new row is checked.
-- The earlier service keeps running: every other ground is written as before. Rollback: services/clinical-core/db/undo/U1397.
BEGIN;
ALTER TABLE discharge_payment_checks
 ADD COLUMN night_hour smallint CHECK (night_hour BETWEEN 0 AND 23),
 ADD COLUMN night_from_hour smallint CHECK (night_from_hour BETWEEN 0 AND 23),
 ADD COLUMN night_until_hour smallint CHECK (night_until_hour BETWEEN 0 AND 23);
COMMENT ON COLUMN discharge_payment_checks.night_hour IS 'The hour at the hospital when billing allowed the night release (V1397); empty for every other ground';
-- COALESCE: a check that ends in NULL would pass. The same hour twice means never; from the later to the earlier hour goes over midnight.
ALTER TABLE discharge_payment_checks ADD CONSTRAINT discharge_payment_checks_night_hours CHECK (CASE WHEN basis = 'NIGHT_RELEASE' THEN COALESCE(
  CASE WHEN night_from_hour < night_until_hour THEN night_hour >= night_from_hour AND night_hour < night_until_hour
       WHEN night_from_hour > night_until_hour THEN night_hour >= night_from_hour OR night_hour < night_until_hour
       ELSE false END, false)
 ELSE night_hour IS NULL AND night_from_hour IS NULL AND night_until_hour IS NULL END) NOT VALID;
COMMIT;
