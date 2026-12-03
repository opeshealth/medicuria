-- MEDICURIA M02 V005 - facility time zone, recurrence rules (expanded into UTC slots) and multi-resource co-booking.
-- Additive. Instants stay UTC (timestamptz); the facility zone only drives rule expansion and display.
BEGIN;
CREATE TABLE medicuria_schedule.facility_settings(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 time_zone varchar(64) NOT NULL CHECK(time_zone ~ '^[A-Za-z][A-Za-z0-9_+/-]{1,63}$'),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 updated_by uuid NOT NULL,updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id)
);
CREATE TABLE medicuria_schedule.recurrence_rules(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,resource_id uuid NOT NULL,
 time_zone varchar(64) NOT NULL,local_start time NOT NULL,
 duration_minutes int NOT NULL CHECK(duration_minutes BETWEEN 5 AND 1440),
 days_of_week smallint[] NOT NULL CHECK(cardinality(days_of_week) BETWEEN 1 AND 7 AND days_of_week <@ ARRAY[1,2,3,4,5,6,7]::smallint[]),
 valid_from date NOT NULL,valid_until date NOT NULL,
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,resource_id) REFERENCES medicuria_schedule.resources(cell_id,facility_id,id),
 CHECK(valid_until>=valid_from AND valid_until<=valid_from+92)
);
ALTER TABLE medicuria_schedule.slots ADD COLUMN recurrence_rule_id uuid;
ALTER TABLE medicuria_schedule.slots ADD FOREIGN KEY(cell_id,facility_id,recurrence_rule_id)
 REFERENCES medicuria_schedule.recurrence_rules(cell_id,facility_id,id);
-- A co-booked slot (room/ward/equipment) held by an appointment whose primary slot is on another resource.
CREATE TABLE medicuria_schedule.appointment_extra_slots(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,appointment_id uuid NOT NULL,slot_id uuid NOT NULL,
 held_by uuid NOT NULL,held_at timestamptz NOT NULL DEFAULT clock_timestamp(),released_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,appointment_id,slot_id),
 FOREIGN KEY(cell_id,facility_id,appointment_id) REFERENCES medicuria_schedule.appointments(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,slot_id) REFERENCES medicuria_schedule.slots(cell_id,facility_id,id)
);
CREATE UNIQUE INDEX m02_one_live_hold_per_slot ON medicuria_schedule.appointment_extra_slots(cell_id,facility_id,slot_id) WHERE released_at IS NULL;
CREATE FUNCTION medicuria_schedule.extra_slot_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' OR OLD.released_at IS NOT NULL
  OR ROW(NEW.cell_id,NEW.facility_id,NEW.appointment_id,NEW.slot_id,NEW.held_by,NEW.held_at)
     IS DISTINCT FROM ROW(OLD.cell_id,OLD.facility_id,OLD.appointment_id,OLD.slot_id,OLD.held_by,OLD.held_at)
 THEN RAISE EXCEPTION 'm02_extra_slot_immutable' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m02_extra_slot_guard BEFORE UPDATE OR DELETE ON medicuria_schedule.appointment_extra_slots
 FOR EACH ROW EXECUTE FUNCTION medicuria_schedule.extra_slot_guard();
CREATE FUNCTION medicuria_schedule.rule_immutable() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'm02_rule_immutable' USING ERRCODE='23514';END $f$;
CREATE TRIGGER m02_rule_immutable BEFORE UPDATE OR DELETE ON medicuria_schedule.recurrence_rules
 FOR EACH ROW EXECUTE FUNCTION medicuria_schedule.rule_immutable();
DO $policy$ DECLARE rel text;BEGIN
 FOREACH rel IN ARRAY ARRAY['facility_settings','recurrence_rules','appointment_extra_slots']
 LOOP
  EXECUTE format('ALTER TABLE medicuria_schedule.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_schedule.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('CREATE POLICY hospital_scope ON medicuria_schedule.%I USING
  (cell_id::text=current_setting(''medicuria.cell'',true) AND facility_id::text=current_setting(''medicuria.facility'',true))
  WITH CHECK(cell_id::text=current_setting(''medicuria.cell'',true) AND facility_id::text=current_setting(''medicuria.facility'',true))',rel);
 END LOOP;
END $policy$;
GRANT SELECT,INSERT,UPDATE ON medicuria_schedule.facility_settings TO medicuria_schedule_runtime;
GRANT SELECT,INSERT ON medicuria_schedule.recurrence_rules TO medicuria_schedule_runtime;
GRANT SELECT,INSERT ON medicuria_schedule.appointment_extra_slots TO medicuria_schedule_runtime;
GRANT UPDATE(released_at) ON medicuria_schedule.appointment_extra_slots TO medicuria_schedule_runtime;
REVOKE ALL ON FUNCTION medicuria_schedule.extra_slot_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_schedule.rule_immutable() FROM PUBLIC;
COMMIT;
