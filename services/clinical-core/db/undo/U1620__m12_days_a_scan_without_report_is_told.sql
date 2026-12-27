-- MEDICURIA U1620 - takes V1620 and R1620 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- The number of days the hospital chose is lost; the earlier service counts one day. Machine faults not yet told to maintenance stay in the outbox.
-- The migrator's list (medicuria_migrator.applied) still names V1620 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout = '10s';
DROP POLICY IF EXISTS m12_machine_fault_outbox_insert ON clinical_outbox;
ALTER TABLE imaging_settings DROP COLUMN unreported_look_back_days;
COMMIT;
