-- MEDICURIA U1393 - takes V1393 and R1393 back. Run by a person, never by the migrator, and only after the earlier services run again.
-- Order when more is taken back: V1395, V1394, then this one. Those two replace only patient_in_emergency and patient_pays_later, which V1393 does not use.
-- What was recorded stays: marks written or lifted meanwhile are facts with their audit record, and so are night releases. Therefore the wider lists of
-- allowed values stay too; the earlier service writes none of the new ones. The records office can still correct any mark.
-- The migrator's list (medicuria_migrator.applied) still names V1393 and R1393 afterwards: remove those two lines by hand, or it will not apply them again.
BEGIN;
DROP TRIGGER IF EXISTS patient_death_lifted_by_emergency ON emergency_case_events;
DROP TRIGGER IF EXISTS patient_death_from_bed_release ON bed_assignments;
DROP FUNCTION IF EXISTS patient_death_lifted_by_emergency();
DROP FUNCTION IF EXISTS patient_death_from_bed_release();
-- its right (R1393) goes with it
DROP FUNCTION IF EXISTS patient_death_rests_on_case(uuid, uuid, uuid, uuid);
ALTER TABLE discharge_payment_checks DROP CONSTRAINT IF EXISTS discharge_payment_checks_night;
COMMIT;
