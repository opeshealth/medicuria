-- MEDICURIA V017 (M25 only, additive): append-only vehicle position fixes received from a GPS/telematics provider through the
-- HMAC-signed callback (same signing contract as the M37 receipts). Positions are operational telemetry for the dispatch board; they never
-- change a trip or vehicle state by themselves. Apply AFTER V001-V016 with the migration role. No provider credential is stored here.
BEGIN;
CREATE TABLE medicuria_operations.vehicle_positions(
 position_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 vehicle_ref uuid NOT NULL,
 provider varchar(40) NOT NULL CHECK(provider ~ '^[a-z0-9_-]{1,40}$'),
 provider_event_id varchar(120) NOT NULL,
 body_digest char(64) NOT NULL CHECK(body_digest ~ '^[0-9a-f]{64}$'),
 key_id varchar(40) NOT NULL,
 latitude numeric(8,5) NOT NULL CHECK(latitude BETWEEN -90 AND 90),
 longitude numeric(8,5) NOT NULL CHECK(longitude BETWEEN -180 AND 180),
 accuracy_m integer NOT NULL CHECK(accuracy_m BETWEEN 0 AND 10000),
 speed_kmh integer CHECK(speed_kmh BETWEEN 0 AND 300),
 heading_deg integer CHECK(heading_deg BETWEEN 0 AND 359),
 recorded_at timestamptz NOT NULL,
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,provider,provider_event_id),
 FOREIGN KEY(cell_id,facility_id,vehicle_ref) REFERENCES medicuria_operations.items(cell_id,facility_id,id)
);
CREATE INDEX vehicle_positions_latest ON medicuria_operations.vehicle_positions(cell_id,facility_id,vehicle_ref,recorded_at DESC,position_id);

CREATE FUNCTION medicuria_operations.vehicle_positions_immutable() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'vehicle positions are append-only' USING ERRCODE='23514';END $f$;
CREATE TRIGGER vehicle_positions_immutable BEFORE UPDATE OR DELETE ON medicuria_operations.vehicle_positions
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.vehicle_positions_immutable();

ALTER TABLE medicuria_operations.vehicle_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.vehicle_positions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.vehicle_positions FROM PUBLIC;
CREATE POLICY operations_scoped_m25_positions ON medicuria_operations.vehicle_positions FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.vehicle_positions TO medicuria_operations_runtime;
REVOKE ALL ON FUNCTION medicuria_operations.vehicle_positions_immutable() FROM PUBLIC;
COMMIT;
