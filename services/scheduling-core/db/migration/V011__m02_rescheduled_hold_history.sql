-- Each uninterrupted hold retains its own identity when an appointment returns to a previous slot.
BEGIN;
ALTER TABLE medicuria_schedule.appointment_extra_slots
 ADD COLUMN hold_id uuid NOT NULL DEFAULT gen_random_uuid(),
 DROP CONSTRAINT appointment_extra_slots_pkey,
 ADD PRIMARY KEY(hold_id);
CREATE INDEX m02_appointment_hold_history ON medicuria_schedule.appointment_extra_slots(cell_id,facility_id,appointment_id,slot_id);
CREATE OR REPLACE FUNCTION medicuria_schedule.extra_slot_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' OR OLD.released_at IS NOT NULL
  OR ROW(NEW.hold_id,NEW.cell_id,NEW.facility_id,NEW.appointment_id,NEW.slot_id,NEW.held_by,NEW.held_at)
     IS DISTINCT FROM ROW(OLD.hold_id,OLD.cell_id,OLD.facility_id,OLD.appointment_id,OLD.slot_id,OLD.held_by,OLD.held_at)
 THEN RAISE EXCEPTION 'm02_extra_slot_immutable' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
COMMIT;
