-- MEDICURIA U1700 (operations-core) - takes V1700 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Afterwards only the drawn register looks at the vehicle rules again, and an emergency has no way out there. Lost: why and by whom an unfit vehicle was sent
-- (the audit records stay).
-- NOT VALID: steps that left on a written reason are kept as they are; every new row is checked.
-- The migrator's list (medicuria_migrator.applied) still names V1700 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
DROP TRIGGER a_m25_trip_departure ON medicuria_operations.transport_assignments;
DROP TRIGGER a_m25_register_departure ON medicuria_operations.transport_register_steps;
DROP FUNCTION medicuria_operations.m25_trip_departure();
DROP FUNCTION medicuria_operations.m25_register_departure();
DROP FUNCTION medicuria_operations.m25_vehicle_refusal(uuid,uuid,text,text);
ALTER TABLE medicuria_operations.transport_assignments DROP CONSTRAINT m25_unfit_trip_needs_reason,
 DROP COLUMN vehicle_refusal,DROP COLUMN vehicle_override_reason,DROP COLUMN vehicle_override_by;
ALTER TABLE medicuria_operations.transport_register_steps DROP CONSTRAINT m25_unfit_vehicle_needs_reason,DROP CONSTRAINT m25_dispatch_needs_vehicle_check;
ALTER TABLE medicuria_operations.transport_register_steps DROP COLUMN vehicle_refusal,DROP COLUMN vehicle_override_reason;
ALTER TABLE medicuria_operations.transport_register_steps ADD CONSTRAINT m25_dispatch_needs_vehicle_check
 CHECK(NOT vehicle_check_required OR NOT (screen='assign' AND step='a1') OR length(btrim(coalesce(note,'')))>=3) NOT VALID;
COMMIT;
