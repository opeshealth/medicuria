-- MEDICURIA U1994 (operations-core) - takes V1994 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again:
-- the newer one calls m25_vehicle_on_trip at every dispatch.
-- Afterwards one vehicle can again be sent from the drawn register and from the working screen at the same time. No stored row is lost.
-- The migrator's list (medicuria_migrator.applied) still names V1994 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
DROP TRIGGER m25_assignment_vehicle_free ON medicuria_operations.transport_assignments;
DROP TRIGGER m25_register_trip_vehicle_free ON medicuria_operations.transport_register_cases;
DROP FUNCTION medicuria_operations.m25_assignment_vehicle_free();
DROP FUNCTION medicuria_operations.m25_register_trip_vehicle_free();
DROP FUNCTION medicuria_operations.m25_vehicle_on_trip(uuid,uuid,text,uuid);
COMMIT;
