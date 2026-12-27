-- MEDICURIA V1700 (M25, additive): every way to send a vehicle keeps the hospital's vehicle rules, and an emergency has a way out.
--  * Until now only the drawn register (V920) looked at refuse_unfit_vehicle, vehicle_check_before_dispatch and vehicle_check_valid_hours. A trip sent from
--    the working screen or the phone left with a vehicle out of service or with an open fault. Both doors now ask one check (VehicleDeparture); the database
--    repeats it here with m25_vehicle_refusal, for the register's step and for the trip.
--  * Setting M25 emergency_leaves_with_reason (ships 1): in an emergency the vehicle may still leave, when the person who sends it writes why. The reason and
--    that person are kept on the step or on the trip. A trip somebody said is not an emergency never has this way out. 0: no way out.
--  * An emergency is a trip nobody said is planned: a request with "Emergency: No" (register), or priority ROUTINE (trip).
-- The database works out the refusal itself, never from what the writer sent. Stored rows are not changed. The earlier service keeps working; a trip it sends
-- with an unfit vehicle is refused as a conflict. Needs V622, V920, V1270, V1326. Undo: U1700.
BEGIN;
SET LOCAL lock_timeout='10s';
-- Why the hospital's rules do not let this vehicle leave now; null: it may. A vehicle that is not in the fleet has no state to look up.
CREATE FUNCTION medicuria_operations.m25_vehicle_refusal(p_cell uuid,p_facility uuid,p_registration text,p_reference text) RETURNS text LANGUAGE plpgsql STABLE AS $f$
DECLARE v_id uuid; v_status text;
BEGIN
 SELECT v.vehicle_id,v.status INTO v_id,v_status FROM medicuria_operations.transport_vehicles v WHERE v.cell_id=p_cell AND v.facility_id=p_facility
  AND upper(regexp_replace(btrim(v.registration),'\s+',' ','g'))=upper(regexp_replace(btrim(p_registration),'\s+',' ','g')) LIMIT 1;
 IF v_id IS NOT NULL AND medicuria_operations.hospital_setting(p_cell,p_facility,'M25','refuse_unfit_vehicle',1)=1 THEN
  IF v_status='OUT_OF_SERVICE' THEN RETURN 'vehicle_out_of_service'; END IF;
  IF EXISTS(SELECT 1 FROM medicuria_operations.transport_vehicle_checks k WHERE k.cell_id=p_cell AND k.facility_id=p_facility AND k.vehicle_id=v_id AND k.status='FAULT') THEN
   RETURN 'vehicle_fault_open'; END IF;
 END IF;
 IF medicuria_operations.hospital_setting(p_cell,p_facility,'M25','vehicle_check_before_dispatch',0)=1 AND length(btrim(coalesce(p_reference,'')))<3
  AND NOT EXISTS(SELECT 1 FROM medicuria_operations.transport_vehicle_checks k WHERE k.cell_id=p_cell AND k.facility_id=p_facility AND k.vehicle_id=v_id AND k.status='SIGNED'
   AND k.decided_at>clock_timestamp()-make_interval(hours=>medicuria_operations.hospital_setting(p_cell,p_facility,'M25','vehicle_check_valid_hours',24)::int)) THEN
  RETURN 'vehicle_check_required'; END IF;
 RETURN NULL;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m25_vehicle_refusal(uuid,uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_operations.m25_vehicle_refusal(uuid,uuid,text,text) TO medicuria_operations_runtime;

ALTER TABLE medicuria_operations.transport_register_steps ADD COLUMN vehicle_refusal varchar(32),ADD COLUMN vehicle_override_reason varchar(500);
COMMENT ON COLUMN medicuria_operations.transport_register_steps.vehicle_refusal IS 'The vehicle rule this emergency dispatch left without; empty when the vehicle was fit';
COMMENT ON COLUMN medicuria_operations.transport_register_steps.vehicle_override_reason IS 'Why it left anyway, written by actor_id';
-- V1270, with the written reason of an emergency as the other way.
ALTER TABLE medicuria_operations.transport_register_steps DROP CONSTRAINT m25_dispatch_needs_vehicle_check;
ALTER TABLE medicuria_operations.transport_register_steps ADD CONSTRAINT m25_dispatch_needs_vehicle_check
 CHECK(NOT vehicle_check_required OR NOT (screen='assign' AND step='a1') OR length(btrim(coalesce(note,'')))>=3 OR length(btrim(coalesce(vehicle_override_reason,'')))>=3);
ALTER TABLE medicuria_operations.transport_register_steps ADD CONSTRAINT m25_unfit_vehicle_needs_reason
 CHECK(vehicle_refusal IS NULL OR length(btrim(coalesce(vehicle_override_reason,'')))>=3);

ALTER TABLE medicuria_operations.transport_assignments ADD COLUMN vehicle_refusal varchar(32),ADD COLUMN vehicle_override_reason varchar(500),ADD COLUMN vehicle_override_by uuid;
COMMENT ON COLUMN medicuria_operations.transport_assignments.vehicle_refusal IS 'The vehicle rule this emergency trip left without; empty when the vehicle was fit';
COMMENT ON COLUMN medicuria_operations.transport_assignments.vehicle_override_by IS 'Who sent it anyway';
ALTER TABLE medicuria_operations.transport_assignments ADD CONSTRAINT m25_unfit_trip_needs_reason
 CHECK(vehicle_refusal IS NULL OR (length(btrim(coalesce(vehicle_override_reason,'')))>=3 AND vehicle_override_by IS NOT NULL));

CREATE FUNCTION medicuria_operations.m25_register_departure() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE plate text; emergency boolean;
BEGIN
 IF NOT(NEW.screen='assign' AND NEW.step='a1') THEN NEW.vehicle_refusal:=NULL; NEW.vehicle_override_reason:=NULL; RETURN NEW; END IF;
 SELECT c.fields->>'f1',NOT EXISTS(SELECT 1 FROM medicuria_operations.transport_register_cases q WHERE q.cell_id=c.cell_id AND q.facility_id=c.facility_id AND q.id=c.source_case
   AND q.screen='trequest' AND q.fields->>'f6'='No')
  INTO plate,emergency FROM medicuria_operations.transport_register_cases c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.id=NEW.case_id;
 NEW.vehicle_refusal:=medicuria_operations.m25_vehicle_refusal(NEW.cell_id,NEW.facility_id,plate,NEW.note);
 IF NEW.vehicle_refusal IS NULL THEN NEW.vehicle_override_reason:=NULL;
 ELSIF NOT coalesce(emergency,false) OR length(btrim(coalesce(NEW.vehicle_override_reason,'')))<3
  OR medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M25','emergency_leaves_with_reason',1)<>1 THEN
  RAISE EXCEPTION 'm25_%',NEW.vehicle_refusal USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m25_register_departure() FROM PUBLIC;
CREATE TRIGGER a_m25_register_departure BEFORE INSERT ON medicuria_operations.transport_register_steps
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m25_register_departure();

CREATE FUNCTION medicuria_operations.m25_trip_departure() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE plate text; check_ref text; priority text;
BEGIN
 -- Only the first departure is checked: a trip that goes on after an escalation is already on the road.
 IF NOT(NEW.state='DISPATCHED' AND OLD.state='ASSIGNED') THEN
  NEW.vehicle_refusal:=OLD.vehicle_refusal; NEW.vehicle_override_reason:=OLD.vehicle_override_reason; NEW.vehicle_override_by:=OLD.vehicle_override_by; RETURN NEW;
 END IF;
 SELECT i.fields->>'plate' INTO plate FROM medicuria_operations.items i
  WHERE i.cell_id=NEW.cell_id AND i.facility_id=NEW.facility_id AND i.id::text=lower(NEW.vehicle_ref) AND i.module_id='M25';
 SELECT i.fields->>'equipmentCheckRef',upper(btrim(coalesce(i.fields->>'requestPriority',''))) INTO check_ref,priority FROM medicuria_operations.items i
  WHERE i.cell_id=NEW.cell_id AND i.facility_id=NEW.facility_id AND i.id=NEW.item_id;
 NEW.vehicle_refusal:=medicuria_operations.m25_vehicle_refusal(NEW.cell_id,NEW.facility_id,plate,check_ref);
 IF NEW.vehicle_refusal IS NULL THEN NEW.vehicle_override_reason:=NULL; NEW.vehicle_override_by:=NULL;
 ELSIF priority='ROUTINE' OR length(btrim(coalesce(NEW.vehicle_override_reason,'')))<3 OR NEW.vehicle_override_by IS NULL
  OR medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M25','emergency_leaves_with_reason',1)<>1 THEN
  RAISE EXCEPTION 'm25_%',NEW.vehicle_refusal USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m25_trip_departure() FROM PUBLIC;
CREATE TRIGGER a_m25_trip_departure BEFORE UPDATE ON medicuria_operations.transport_assignments
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m25_trip_departure();
COMMIT;
