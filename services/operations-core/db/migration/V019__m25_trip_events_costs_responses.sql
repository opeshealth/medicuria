-- MEDICURIA V019 (M25 only, additive): trip event log (pickup/position), driver dispatch responses and trip cost references.
-- Reference/evidence tables only: no trip state is changed here and no external provider connectivity is claimed.
BEGIN;
CREATE TABLE medicuria_operations.transport_trip_events(
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, trip_ref uuid NOT NULL,
 event_type varchar(12) NOT NULL CHECK(event_type IN('PICKUP','DEPARTED','ARRIVED','POSITION')),
 occurred_at timestamptz NOT NULL,
 latitude numeric(8,5) CHECK(latitude BETWEEN -90 AND 90),
 longitude numeric(8,5) CHECK(longitude BETWEEN -180 AND 180),
 source varchar(40) NOT NULL CHECK(source ~ '^[a-z0-9_-]{1,40}$'),
 source_event_id varchar(120) NOT NULL CHECK(source_event_id<>''),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((latitude IS NULL)=(longitude IS NULL)),
 CHECK(event_type<>'POSITION' OR latitude IS NOT NULL),
 FOREIGN KEY(cell_id,facility_id,trip_ref) REFERENCES medicuria_operations.items(cell_id,facility_id,id),
 UNIQUE(cell_id,facility_id,trip_ref,source,source_event_id)
);
CREATE INDEX transport_trip_events_trip ON medicuria_operations.transport_trip_events(cell_id,facility_id,trip_ref,occurred_at,event_id);
CREATE TABLE medicuria_operations.transport_dispatch_responses(
 response_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, trip_ref uuid NOT NULL,
 driver_id uuid NOT NULL,
 decision varchar(8) NOT NULL CHECK(decision IN('ACCEPTED','REJECTED')),
 reason varchar(200),
 responded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(decision='ACCEPTED' OR char_length(btrim(coalesce(reason,'')))>=5),
 FOREIGN KEY(cell_id,facility_id,trip_ref) REFERENCES medicuria_operations.items(cell_id,facility_id,id),
 UNIQUE(cell_id,facility_id,trip_ref,driver_id)
);
CREATE TABLE medicuria_operations.transport_cost_references(
 cost_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, trip_ref uuid NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor>=0 AND amount_minor<=1000000000000),
 currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 cost_centre_ref varchar(160) NOT NULL CHECK(cost_centre_ref<>''),
 note_ref varchar(160) NOT NULL DEFAULT '-',
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,trip_ref) REFERENCES medicuria_operations.items(cell_id,facility_id,id),
 UNIQUE(cell_id,facility_id,trip_ref,cost_centre_ref,note_ref)
);
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['transport_trip_events','transport_dispatch_responses','transport_cost_references'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY m25_scoped ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
  EXECUTE format('GRANT SELECT,INSERT ON medicuria_operations.%I TO medicuria_operations_runtime',rel);
 END LOOP;
END $rls$;
COMMIT;
