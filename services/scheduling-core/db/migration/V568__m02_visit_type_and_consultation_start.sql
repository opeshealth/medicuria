-- MEDICURIA M02 V568 - two things the approved Doctor drawing (Appointments) needs from an appointment.
-- 1. visit_type: what the visit is for, as drawn (Consultation, Follow-up, Review results, Procedure). Nullable: older bookings and
--    bookings made by other screens have none, and are shown as "Not recorded". It never changes after the booking.
-- 2. consultation_started_at / _by: the drawn step "With doctor" between Arrived and Completed. The appointment stays ARRIVED, so every
--    reader of the status keeps working. The stamp is written once, only while ARRIVED, and never changed afterwards.
-- Additive only: no new table, policy or grant. appointments already carries FORCE row-level security and the M39 write fence, and the
-- restricted runtime role already holds INSERT and UPDATE on it (V001).
BEGIN;
ALTER TABLE medicuria_schedule.appointments
 ADD COLUMN visit_type varchar(24),
 ADD COLUMN consultation_started_at timestamptz,
 ADD COLUMN consultation_started_by uuid,
 ADD CONSTRAINT m02_appointment_visit_type CHECK(visit_type IS NULL OR visit_type IN('CONSULTATION','FOLLOW_UP','RESULTS_REVIEW','PROCEDURE')),
 ADD CONSTRAINT m02_appointment_consultation_stamp CHECK((consultation_started_at IS NULL)=(consultation_started_by IS NULL)),
 ADD CONSTRAINT m02_appointment_consultation_state CHECK(consultation_started_at IS NULL OR status IN('ARRIVED','FULFILLED','CANCELLED'));

-- The V002 guard with one more step: ARRIVED stays ARRIVED while the consultation stamp is written for the first time.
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

-- The V003 rule (no appointment change without its audit and outbox rows) also knows the new step.
CREATE OR REPLACE FUNCTION medicuria_schedule.appointment_audit_required()
RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_schedule.audit_events AS ae
  JOIN medicuria_schedule.outbox AS ob ON ob.id=ae.id
  WHERE ae.cell_id=NEW.cell_id AND ae.facility_id=NEW.facility_id
   AND ae.aggregate_id=NEW.id AND ae.aggregate_type='appointment'
   AND ae.version=NEW.version AND ae.action IN (NEW.status,'REQUEST','RESCHEDULE','CONSULTATION_STARTED')
   AND ob.cell_id=NEW.cell_id AND ob.facility_id=NEW.facility_id AND ob.aggregate_id=NEW.id)
 THEN RAISE EXCEPTION 'm02_unaudited_appointment' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_schedule.appointment_transition_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_schedule.appointment_audit_required() FROM PUBLIC;
COMMIT;
