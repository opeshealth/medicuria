-- MEDICURIA V1994 (M25, additive): one vehicle has one open trip, whichever page sent it.
--  * A trip of the working screen or the phone reserves its vehicle in transport_assignments (V004); a trip of the drawn register (V920) names its vehicle
--    only through its assignment, by the registration. Neither looked at the other, and two register trips could leave with the same vehicle.
--  * Open means: a reservation still active, or a register trip on its way or arrived and not handed over (SENT, PROGRESS).
--  * m25_vehicle_on_trip answers for both, and is the one rule: the service asks it first, the two triggers ask it again. It holds a lock on the vehicle until
--    the transaction ends, so two dispatchers who press at the same moment are told apart.
--  * A register trip typed without the number of an assignment names no vehicle: there is nothing to compare, and it is accepted as before.
-- This is never a hospital setting: a vehicle cannot be at two places. Stored rows are not changed; two trips already open with one vehicle both finish normally.
-- The earlier service keeps working: a second trip is refused as a conflict. Needs V920, V1298. Undo: U1994.
BEGIN;
SET LOCAL lock_timeout='10s';
-- p_except: the trip being written or the assignment it starts from, so that it never stands in its own way.
CREATE FUNCTION medicuria_operations.m25_vehicle_on_trip(p_cell uuid,p_facility uuid,p_registration text,p_except uuid) RETURNS boolean LANGUAGE plpgsql VOLATILE AS $f$
DECLARE plate text:=upper(regexp_replace(btrim(coalesce(p_registration,'')),'\s+',' ','g'));
BEGIN
 IF plate='' THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('m25.vehicle|'||p_cell::text||p_facility::text||'|'||plate,0));
 RETURN EXISTS(SELECT 1 FROM medicuria_operations.transport_assignments t JOIN medicuria_operations.items v ON v.cell_id=t.cell_id AND v.facility_id=t.facility_id AND v.id::text=t.vehicle_ref
   WHERE t.cell_id=p_cell AND t.facility_id=p_facility AND t.active AND t.item_id IS DISTINCT FROM p_except
    AND upper(regexp_replace(btrim(v.fields->>'plate'),'\s+',' ','g'))=plate)
  OR EXISTS(SELECT 1 FROM medicuria_operations.transport_register_cases r JOIN medicuria_operations.transport_register_cases a ON a.cell_id=r.cell_id AND a.facility_id=r.facility_id AND a.id=r.source_case
   WHERE r.cell_id=p_cell AND r.facility_id=p_facility AND r.screen='trips' AND r.status IN('SENT','PROGRESS') AND a.screen='assign'
    AND r.id IS DISTINCT FROM p_except AND a.id IS DISTINCT FROM p_except AND upper(regexp_replace(btrim(a.fields->>'f1'),'\s+',' ','g'))=plate);
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m25_vehicle_on_trip(uuid,uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_operations.m25_vehicle_on_trip(uuid,uuid,text,uuid) TO medicuria_operations_runtime;

CREATE FUNCTION medicuria_operations.m25_register_trip_vehicle_free() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE plate text;
BEGIN
 SELECT a.fields->>'f1' INTO plate FROM medicuria_operations.transport_register_cases a
  WHERE a.cell_id=NEW.cell_id AND a.facility_id=NEW.facility_id AND a.id=NEW.source_case AND a.screen='assign';
 IF medicuria_operations.m25_vehicle_on_trip(NEW.cell_id,NEW.facility_id,plate,NEW.source_case) THEN
  RAISE EXCEPTION 'm25_vehicle_on_trip' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m25_register_trip_vehicle_free() FROM PUBLIC;
CREATE TRIGGER m25_register_trip_vehicle_free BEFORE INSERT ON medicuria_operations.transport_register_cases
 FOR EACH ROW WHEN (NEW.screen='trips' AND NEW.source_case IS NOT NULL) EXECUTE FUNCTION medicuria_operations.m25_register_trip_vehicle_free();

CREATE FUNCTION medicuria_operations.m25_assignment_vehicle_free() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE plate text;
BEGIN
 SELECT v.fields->>'plate' INTO plate FROM medicuria_operations.items v WHERE v.cell_id=NEW.cell_id AND v.facility_id=NEW.facility_id AND v.id::text=NEW.vehicle_ref;
 IF medicuria_operations.m25_vehicle_on_trip(NEW.cell_id,NEW.facility_id,plate,NEW.item_id) THEN
  RAISE EXCEPTION 'm25_vehicle_on_trip' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m25_assignment_vehicle_free() FROM PUBLIC;
-- At the reservation only: the later states of the same trip never ask again.
CREATE TRIGGER m25_assignment_vehicle_free BEFORE INSERT ON medicuria_operations.transport_assignments
 FOR EACH ROW WHEN (NEW.active) EXECUTE FUNCTION medicuria_operations.m25_assignment_vehicle_free();
COMMIT;
