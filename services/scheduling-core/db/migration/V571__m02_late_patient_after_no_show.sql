-- MEDICURIA M02 V571 - a patient marked "did not come" who comes later the same day may still be marked arrived.
-- The V568 guard with one more step, NO_SHOW to ARRIVED within the day. Everything else is unchanged; no column, policy or grant.
BEGIN;
CREATE OR REPLACE FUNCTION medicuria_schedule.appointment_transition_guard()
RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm02_appointment_delete_denied' USING ERRCODE='23514';END IF;
 IF NEW.version<>OLD.version+1 OR
 ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.patient_ref,NEW.proof_id,NEW.creator_id,NEW.created_at,NEW.visit_type)
 IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.patient_ref,OLD.proof_id,OLD.creator_id,OLD.created_at,OLD.visit_type)
 OR NOT (
  (OLD.status='REQUESTED' AND NEW.status IN('CONFIRMED','CANCELLED')) OR
  (OLD.status='CONFIRMED' AND NEW.status IN('ARRIVED','CANCELLED','NO_SHOW')) OR
  (OLD.status='ARRIVED' AND NEW.status IN('FULFILLED','CANCELLED')) OR
  -- The person marked as not come has come after all, on the day of the appointment (the service checks the hospital's day; this bounds it).
  (OLD.status='NO_SHOW' AND NEW.status='ARRIVED' AND EXISTS(SELECT 1 FROM medicuria_schedule.slots s
    WHERE s.cell_id=OLD.cell_id AND s.facility_id=OLD.facility_id AND s.id=OLD.slot_id AND s.starts_at>clock_timestamp()-interval '24 hours')) OR
  (OLD.status='ARRIVED' AND NEW.status='ARRIVED' AND OLD.consultation_started_at IS NULL AND NEW.consultation_started_at IS NOT NULL) OR
  (OLD.status IN('REQUESTED','CONFIRMED') AND NEW.status=OLD.status AND
   NEW.slot_id<>OLD.slot_id)
 ) THEN RAISE EXCEPTION 'm02_appointment_transition_denied' USING ERRCODE='23514';END IF;
 -- The stamp belongs to the one step above: no other change may write, move or clear it.
 IF NOT (OLD.status='ARRIVED' AND NEW.status='ARRIVED') AND
  ROW(NEW.consultation_started_at,NEW.consultation_started_by) IS DISTINCT FROM ROW(OLD.consultation_started_at,OLD.consultation_started_by) THEN
  RAISE EXCEPTION 'm02_consultation_stamp_denied' USING ERRCODE='23514';END IF;
 IF OLD.status NOT IN('REQUESTED','CONFIRMED') AND NEW.slot_id<>OLD.slot_id THEN
  RAISE EXCEPTION 'm02_slot_change_denied' USING ERRCODE='23514';END IF;
 IF OLD.status<>NEW.status AND NEW.slot_id<>OLD.slot_id THEN
  RAISE EXCEPTION 'm02_transition_and_reschedule_not_atomic' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;

REVOKE ALL ON FUNCTION medicuria_schedule.appointment_transition_guard() FROM PUBLIC;
COMMIT;
