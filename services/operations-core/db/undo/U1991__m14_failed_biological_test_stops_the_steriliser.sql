-- MEDICURIA U1991 (operations-core) - takes V1991 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Afterwards a steriliser with a failed biological test starts cycles and has its loads released again, as before. Lost: the two stamps; the cycles,
-- the tests and their audit records stay.
-- The migrator's list (medicuria_migrator.applied) still names V1991 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
ALTER TABLE medicuria_operations.m14_cssd_cycles DROP CONSTRAINT m14_cssd_cycle_biological_test;
DROP TRIGGER a_m14_cssd_cycle_biological_rule ON medicuria_operations.m14_cssd_cycles;
DROP FUNCTION medicuria_operations.m14_cssd_cycle_biological_rule();
ALTER TABLE medicuria_operations.m14_cssd_cycles DROP COLUMN biological_failed;
ALTER TABLE medicuria_operations.m14_cssd_cycles DROP COLUMN biological_stop;
COMMIT;
