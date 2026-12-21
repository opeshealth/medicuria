-- MEDICURIA M02 V569 - what the approved Doctor drawing (Follow-ups, Details) does with a follow-up: record what happened on a call,
-- move it to a new date, and close it.
-- 1. follow_up_events: one append-only row per call outcome and per move. A call that was not made is not recorded.
-- 2. follow_ups.waitlist_id: the waiting-list entry written with the follow-up, so that both stay one line and stay in step.
-- 3. A follow-up may let go of an appointment that was cancelled or missed, so that it can be moved. The event keeps which one it was.
-- 4. The wished window of a WAITING waiting-list entry may be moved. The service does this only together with its follow-up.
-- Additive only; existing rows keep waitlist_id NULL.
BEGIN;
ALTER TABLE medicuria_schedule.follow_ups
 ADD COLUMN waitlist_id uuid,
 ADD CONSTRAINT m02_follow_up_waitlist FOREIGN KEY(cell_id,facility_id,waitlist_id) REFERENCES medicuria_schedule.waitlist(cell_id,facility_id,id);
-- One follow-up per waiting-list entry; the index also serves the foreign key.
CREATE UNIQUE INDEX m02_follow_ups_waitlist ON medicuria_schedule.follow_ups(cell_id,facility_id,waitlist_id) WHERE waitlist_id IS NOT NULL;

CREATE TABLE medicuria_schedule.follow_up_events(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 follow_up_id uuid NOT NULL,
 kind varchar(8) NOT NULL CHECK(kind IN('CALL','MOVE')),
 outcome varchar(24) CHECK(outcome IN('PATIENT_COMING','NO_ANSWER','PATIENT_BETTER','SENT_ELSEWHERE')),
 from_due date,to_due date,
 released_appointment_id uuid,
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,follow_up_id) REFERENCES medicuria_schedule.follow_ups(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,released_appointment_id) REFERENCES medicuria_schedule.appointments(cell_id,facility_id,id),
 CONSTRAINT m02_follow_up_event_shape CHECK(
  (kind='CALL' AND outcome IS NOT NULL AND from_due IS NULL AND to_due IS NULL AND released_appointment_id IS NULL) OR
  (kind='MOVE' AND outcome IS NULL AND from_due IS NOT NULL AND to_due IS NOT NULL))
);
CREATE INDEX m02_follow_up_events_of ON medicuria_schedule.follow_up_events(cell_id,facility_id,follow_up_id,kind,recorded_at);
CREATE INDEX m02_follow_up_events_appointment ON medicuria_schedule.follow_up_events(cell_id,facility_id,released_appointment_id) WHERE released_appointment_id IS NOT NULL;
-- Written once, never changed: the same immutable-row function as the audit table.
CREATE TRIGGER m02_follow_up_events_append_only BEFORE UPDATE OR DELETE ON medicuria_schedule.follow_up_events
 FOR EACH ROW EXECUTE FUNCTION medicuria_schedule.audit_immutable();
CREATE TRIGGER m02_follow_up_events_no_truncate BEFORE TRUNCATE ON medicuria_schedule.follow_up_events
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_schedule.audit_immutable();

ALTER TABLE medicuria_schedule.follow_up_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_schedule.follow_up_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_schedule.follow_up_events FROM PUBLIC;
CREATE POLICY hospital_scope ON medicuria_schedule.follow_up_events TO medicuria_schedule_runtime USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK(cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT ON medicuria_schedule.follow_up_events TO medicuria_schedule_runtime;

-- The V100 guard; new are the fixed waiting-list entry (same patient) and letting go of an appointment that ended without the patient.
CREATE OR REPLACE FUNCTION medicuria_schedule.follow_up_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm02_follow_up_delete_denied' USING ERRCODE='23514';END IF;
 IF NEW.waitlist_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM medicuria_schedule.waitlist w WHERE w.cell_id=NEW.cell_id
    AND w.facility_id=NEW.facility_id AND w.id=NEW.waitlist_id AND w.patient_ref=NEW.patient_ref) THEN
  RAISE EXCEPTION 'm02_follow_up_wrong_patient' USING ERRCODE='23514';END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'OPEN' OR NEW.version<>1 THEN RAISE EXCEPTION 'm02_follow_up_intake_denied' USING ERRCODE='23514';END IF;
  RETURN NEW;
 END IF;
 IF NEW.version<>OLD.version+1 OR OLD.status<>'OPEN'
  OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.patient_ref,NEW.requested_by,NEW.created_at,NEW.waitlist_id)
     IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.patient_ref,OLD.requested_by,OLD.created_at,OLD.waitlist_id)
  OR (OLD.appointment_id IS NOT NULL AND NEW.appointment_id IS DISTINCT FROM OLD.appointment_id
   AND NOT (NEW.appointment_id IS NULL AND EXISTS(SELECT 1 FROM medicuria_schedule.appointments a WHERE a.cell_id=OLD.cell_id
     AND a.facility_id=OLD.facility_id AND a.id=OLD.appointment_id AND a.status IN('CANCELLED','NO_SHOW')))) THEN
  RAISE EXCEPTION 'm02_follow_up_transition_denied' USING ERRCODE='23514';END IF;
 -- A linked appointment must be for the same patient.
 IF NEW.appointment_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM medicuria_schedule.appointments a WHERE a.cell_id=NEW.cell_id
    AND a.facility_id=NEW.facility_id AND a.id=NEW.appointment_id AND a.patient_ref=NEW.patient_ref) THEN
  RAISE EXCEPTION 'm02_follow_up_wrong_patient' USING ERRCODE='23514';END IF;
 NEW.updated_at:=clock_timestamp();
 RETURN NEW;
END $f$;

-- The V567 guard with one more step: WAITING stays WAITING while only its wished window moves.
CREATE OR REPLACE FUNCTION medicuria_schedule.waitlist_state_guard()
RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE window_moves boolean;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm02_waitlist_delete_denied' USING ERRCODE='23514';END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'WAITING' OR NEW.version<>1 OR NEW.offered_slot_id IS NOT NULL
   OR NEW.appointment_id IS NOT NULL OR NEW.offer_expires_at IS NOT NULL OR NEW.cancel_reason IS NOT NULL THEN
   RAISE EXCEPTION 'm02_waitlist_intake_denied' USING ERRCODE='23514';END IF;
  RETURN NEW;
 END IF;
 window_moves:=OLD.status='WAITING' AND NEW.status='WAITING'
  AND ROW(NEW.preferred_from,NEW.preferred_until) IS DISTINCT FROM ROW(OLD.preferred_from,OLD.preferred_until);
 IF NEW.version<>OLD.version+1 OR
  ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.patient_ref,NEW.proof_id,
      NEW.resource_id,NEW.created_by,NEW.created_at,NEW.priority)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.patient_ref,OLD.proof_id,
      OLD.resource_id,OLD.created_by,OLD.created_at,OLD.priority)
  OR (NOT window_moves AND ROW(NEW.preferred_from,NEW.preferred_until) IS DISTINCT FROM ROW(OLD.preferred_from,OLD.preferred_until))
  OR NOT (window_moves OR
          (OLD.status='WAITING' AND NEW.status='OFFERED') OR
          (OLD.status='OFFERED' AND NEW.status='BOOKED') OR
          (OLD.status='OFFERED' AND NEW.status='EXPIRED' AND NEW.offered_slot_id=OLD.offered_slot_id
           AND NEW.offer_expires_at IS NOT DISTINCT FROM OLD.offer_expires_at) OR
          (OLD.status='OFFERED' AND NEW.status='WAITING' AND OLD.offer_expires_at IS NOT NULL
           AND OLD.offer_expires_at<=clock_timestamp() AND NEW.offered_slot_id IS NULL AND NEW.offer_expires_at IS NULL) OR
          (OLD.status IN('WAITING','OFFERED') AND NEW.status='CANCELLED'
           AND NEW.offered_slot_id IS NULL AND NEW.offer_expires_at IS NULL AND NEW.appointment_id IS NULL)) THEN
  RAISE EXCEPTION 'm02_waitlist_transition_denied' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_schedule.follow_up_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_schedule.waitlist_state_guard() FROM PUBLIC;

-- The M39 cell write fence covers the new table as well (same call as V565).
DO $fence$
BEGIN
 IF to_regprocedure('medicuria_schedule_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_schedule_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
