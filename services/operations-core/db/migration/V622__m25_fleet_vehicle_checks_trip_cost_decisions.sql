-- MEDICURIA V622: transport fleet register, pre-shift vehicle checks and trip cost decisions (M25, drawing 17 Fleet, Vehicle checks,
-- Trip costs). Before this the board gave only a plate and a position, checks had no store and trip costs could be added but not listed
-- or checked. Vehicles and checks are never deleted; their status moves forward one version at a time. A cost decision is written once
-- and never by the person who recorded the cost. Every change is audited (audit_events) with an outbox row in the same transaction by
-- the service. FORCE row-level security per hospital cell and facility.
BEGIN;

CREATE TABLE medicuria_operations.transport_vehicles(
 vehicle_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 registration varchar(20) NOT NULL CHECK(registration ~ '^[A-Z0-9 -]{2,20}$'),
 kind varchar(12) NOT NULL CHECK(kind IN('AMBULANCE','UTILITY')),
 insurance_until date NOT NULL,
 next_service_on date NOT NULL,
 status varchar(16) NOT NULL DEFAULT 'IN_SERVICE' CHECK(status IN('IN_SERVICE','OUT_OF_SERVICE')),
 status_note varchar(500),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_by uuid NOT NULL, command_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,vehicle_id),
 UNIQUE(cell_id,facility_id,registration),
 UNIQUE(cell_id,facility_id,created_by,command_id)
);

CREATE TABLE medicuria_operations.transport_vehicle_checks(
 check_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 vehicle_id uuid NOT NULL,
 fuel varchar(4) NOT NULL CHECK(fuel IN('FULL','HALF','LOW')),
 oxygen varchar(4) NOT NULL CHECK(oxygen IN('FULL','LOW')),
 kit_complete boolean NOT NULL,
 faults varchar(1000),
 status varchar(8) NOT NULL DEFAULT 'NEW' CHECK(status IN('NEW','SIGNED','FAULT','FIXED')),
 status_note varchar(500),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 recorded_by uuid NOT NULL, command_id uuid NOT NULL,
 decided_by uuid, decided_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,vehicle_id) REFERENCES medicuria_operations.transport_vehicles(cell_id,facility_id,vehicle_id),
 UNIQUE(cell_id,facility_id,recorded_by,command_id),
 CHECK(status NOT IN('FAULT','FIXED') OR length(btrim(COALESCE(status_note,'')))>=3)
);
CREATE INDEX transport_vehicle_checks_recent ON medicuria_operations.transport_vehicle_checks(cell_id,facility_id,created_at DESC);

CREATE TABLE medicuria_operations.transport_cost_decisions(
 cost_id uuid PRIMARY KEY REFERENCES medicuria_operations.transport_cost_references(cost_id),
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 decision varchar(8) NOT NULL CHECK(decision IN('APPROVED','REFUSED')),
 note varchar(500),
 decided_by uuid NOT NULL, command_id uuid NOT NULL,
 decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(decision<>'REFUSED' OR length(btrim(COALESCE(note,'')))>=3)
);

-- Identity never changes; status moves forward one version at a time.
CREATE FUNCTION medicuria_operations.transport_vehicle_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF ROW(NEW.vehicle_id,NEW.cell_id,NEW.facility_id,NEW.registration,NEW.kind,NEW.created_by,NEW.command_id,NEW.created_at)
    IS DISTINCT FROM ROW(OLD.vehicle_id,OLD.cell_id,OLD.facility_id,OLD.registration,OLD.kind,OLD.created_by,OLD.command_id,OLD.created_at) THEN
  RAISE EXCEPTION 'transport_vehicle_immutable' USING ERRCODE='23514'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'transport_vehicle_version_invalid' USING ERRCODE='23514'; END IF;
 NEW.updated_at:=clock_timestamp();
 RETURN NEW;
END $g$;
CREATE TRIGGER transport_vehicle_guard BEFORE UPDATE ON medicuria_operations.transport_vehicles
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.transport_vehicle_guard();

CREATE FUNCTION medicuria_operations.transport_check_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF ROW(NEW.check_id,NEW.cell_id,NEW.facility_id,NEW.vehicle_id,NEW.fuel,NEW.oxygen,NEW.kit_complete,NEW.faults,NEW.recorded_by,NEW.command_id,NEW.created_at)
    IS DISTINCT FROM ROW(OLD.check_id,OLD.cell_id,OLD.facility_id,OLD.vehicle_id,OLD.fuel,OLD.oxygen,OLD.kit_complete,OLD.faults,OLD.recorded_by,OLD.command_id,OLD.created_at) THEN
  RAISE EXCEPTION 'transport_check_immutable' USING ERRCODE='23514'; END IF;
 IF NOT ((OLD.status='NEW' AND NEW.status IN('SIGNED','FAULT')) OR (OLD.status='FAULT' AND NEW.status='FIXED')) THEN
  RAISE EXCEPTION 'transport_check_transition_invalid' USING ERRCODE='23514'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'transport_check_version_invalid' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER transport_check_guard BEFORE UPDATE ON medicuria_operations.transport_vehicle_checks
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.transport_check_guard();

-- Nobody decides a cost they recorded; a decision is written once.
CREATE FUNCTION medicuria_operations.transport_cost_decision_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
DECLARE c record;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'transport_cost_decision_append_only' USING ERRCODE='42501'; END IF;
 SELECT cell_id,facility_id,recorded_by INTO c FROM medicuria_operations.transport_cost_references WHERE cost_id=NEW.cost_id;
 IF c IS NULL OR c.cell_id<>NEW.cell_id OR c.facility_id<>NEW.facility_id THEN RAISE EXCEPTION 'transport_cost_not_found' USING ERRCODE='23503'; END IF;
 IF c.recorded_by=NEW.decided_by THEN RAISE EXCEPTION 'transport_cost_same_person' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER transport_cost_decision_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_operations.transport_cost_decisions
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.transport_cost_decision_guard();
CREATE FUNCTION medicuria_operations.transport_no_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'transport_register_never_deleted' USING ERRCODE='42501'; END $$;
CREATE TRIGGER transport_vehicles_no_delete BEFORE DELETE ON medicuria_operations.transport_vehicles FOR EACH ROW EXECUTE FUNCTION medicuria_operations.transport_no_delete();
CREATE TRIGGER transport_checks_no_delete BEFORE DELETE ON medicuria_operations.transport_vehicle_checks FOR EACH ROW EXECUTE FUNCTION medicuria_operations.transport_no_delete();

DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['transport_vehicles','transport_vehicle_checks','transport_cost_decisions']
 LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format(
   'CREATE POLICY operations_scoped_access ON medicuria_operations.%I ' ||
   'FOR ALL TO medicuria_operations_runtime ' ||
   'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid ' ||
   'AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) ' ||
   'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid ' ||
   'AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $rls$;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.transport_vehicles,medicuria_operations.transport_vehicle_checks TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.transport_cost_decisions TO medicuria_operations_runtime;

SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
