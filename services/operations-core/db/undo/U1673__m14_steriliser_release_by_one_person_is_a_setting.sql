-- MEDICURIA U1673 (operations-core) - takes V1673 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Afterwards a steriliser load is released by another person in every case again, as V538 asks. Lost: the stamp; the cycles and their audit records stay.
-- NOT VALID: loads one person decided while the setting allowed it are kept as they are; every new decision is checked.
-- The migrator's list (medicuria_migrator.applied) still names V1673 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
DROP TRIGGER a_m14_cssd_cycle_person_rule ON medicuria_operations.m14_cssd_cycles;
DROP FUNCTION medicuria_operations.m14_cssd_cycle_person_rule();
ALTER TABLE medicuria_operations.m14_cssd_cycles DROP CONSTRAINT m14_cssd_cycle_second_person;
ALTER TABLE medicuria_operations.m14_cssd_cycles ADD CONSTRAINT m14_cssd_cycle_second_person CHECK(decided_by IS NULL OR decided_by<>started_by) NOT VALID;
ALTER TABLE medicuria_operations.m14_cssd_cycles DROP COLUMN single_person_allowed;
COMMIT;
