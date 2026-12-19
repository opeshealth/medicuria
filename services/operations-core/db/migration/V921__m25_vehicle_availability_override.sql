-- MEDICURIA V921: manual vehicle availability on the dispatch board (drawing 17 "Mark busy" / "Back and free"), as dispatch systems allow.
-- An override is an audited vehicle status event (reason kept when given; the drawn step has no reason field), never an edit: rows are append-only. The board shows the latest override of
-- a vehicle only until the next trip event of that vehicle (an assignment or any audited trip transition after it) clears it.
-- vehicle_ref is the board's vehicle (items, record_type VEHICLE). FORCE row-level security per cell and facility.
BEGIN;
CREATE TABLE medicuria_operations.transport_vehicle_availability_events(
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 vehicle_ref uuid NOT NULL,
 availability varchar(8) NOT NULL CHECK(availability IN('BUSY','FREE')),
 reason varchar(500) CHECK(reason IS NULL OR length(btrim(reason))>=3),
 recorded_by uuid NOT NULL, command_id uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,recorded_by,command_id)
);
CREATE INDEX transport_vehicle_availability_latest ON medicuria_operations.transport_vehicle_availability_events(cell_id,facility_id,vehicle_ref,recorded_at DESC);
CREATE TRIGGER transport_vehicle_availability_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.transport_vehicle_availability_events
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.transport_no_delete();
ALTER TABLE medicuria_operations.transport_vehicle_availability_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.transport_vehicle_availability_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.transport_vehicle_availability_events FROM PUBLIC;
CREATE POLICY operations_scoped_access ON medicuria_operations.transport_vehicle_availability_events FOR ALL TO medicuria_operations_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.transport_vehicle_availability_events TO medicuria_operations_runtime;
SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
