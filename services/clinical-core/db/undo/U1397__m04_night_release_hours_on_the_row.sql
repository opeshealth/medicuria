-- MEDICURIA U1397 - takes V1397 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again; before U1393.
-- Only the check goes. The three columns stay: they say under which hours a patient left, and the earlier service does not write them.
-- The migrator's list (medicuria_migrator.applied) still names V1397 afterwards. To apply it again, remove that line and drop the three columns by hand.
BEGIN;
ALTER TABLE discharge_payment_checks DROP CONSTRAINT IF EXISTS discharge_payment_checks_night_hours;
COMMIT;
