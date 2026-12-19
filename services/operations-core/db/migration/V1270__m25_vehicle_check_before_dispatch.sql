-- M25 drawing 17 settings page: "Vehicle check needed before dispatch" is the hospital setting M25/vehicle_check_before_dispatch
-- (0 = no, default; 1 = yes), changed through the operations facility-settings two-person flow. The value in force is stamped on each
-- step row; the database refuses a dispatch (assign a1, OK -> SENT) without the vehicle check reference in its note while it is on.
BEGIN;
ALTER TABLE medicuria_operations.transport_register_steps ADD COLUMN vehicle_check_required boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_operations.transport_register_steps ADD CONSTRAINT m25_dispatch_needs_vehicle_check
 CHECK(NOT vehicle_check_required OR NOT (screen='assign' AND step='a1') OR length(btrim(coalesce(note,'')))>=3);
COMMIT;
