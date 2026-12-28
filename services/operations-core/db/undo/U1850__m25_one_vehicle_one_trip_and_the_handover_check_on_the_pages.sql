-- MEDICURIA U1850 (operations-core) - takes V1850 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Afterwards the pages send a vehicle that is still on another trip, and hand a patient over whatever transport_handover_check says. Lost: the stamp of that
-- setting on the handover steps. The trips and their steps stay.
-- The migrator's list (medicuria_migrator.applied) still names V1850 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
DROP TRIGGER b_m25_register_handover_check ON medicuria_operations.transport_register_steps;
DROP TRIGGER m25_register_trip_start ON medicuria_operations.transport_register_cases;
DROP FUNCTION medicuria_operations.m25_register_handover_check();
DROP FUNCTION medicuria_operations.m25_register_handover_refusal(uuid,uuid,uuid,uuid,uuid);
DROP FUNCTION medicuria_operations.m25_register_trip_start();
DROP FUNCTION medicuria_operations.m25_other_open_trip(uuid,uuid,uuid);
DROP FUNCTION medicuria_operations.m25_crew_names(text);
ALTER TABLE medicuria_operations.transport_register_steps DROP COLUMN handover_check_required;
COMMIT;
