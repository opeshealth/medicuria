-- MEDICURIA M02 V100 - doctor follow-ups. An appointment carries no purpose, so a follow-up the doctor asked for could not be told from any
-- other visit (drawn doctor "Follow-ups" page: Patient, Why, Due, Where it stands). A follow-up records who asked, the patient, the due
-- date, why, and a phone number to call the patient on when it is missed. When an appointment is booked for it, the appointment is linked;
-- "where it stands" is then read from that appointment's own status. Never deleted: DONE or CANCELLED close it.
-- Contract: contracts/openapi/medicuria-m02-follow-ups-v1.yaml. Additive only.
BEGIN;
CREATE TABLE medicuria_schedule.follow_ups(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 patient_ref uuid NOT NULL,
 due_on date NOT NULL,
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>=2),
 contact_phone varchar(32) CHECK(contact_phone IS NULL OR contact_phone ~ '^\+?[0-9 ()-]{6,32}$'),
 status varchar(12) NOT NULL DEFAULT 'OPEN' CHECK(status IN('OPEN','DONE','CANCELLED')),
 appointment_id uuid,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 requested_by uuid NOT NULL,last_actor uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,appointment_id) REFERENCES medicuria_schedule.appointments(cell_id,facility_id,id)
);
CREATE INDEX m02_follow_ups_due ON medicuria_schedule.follow_ups(cell_id,facility_id,due_on,id);
CREATE INDEX m02_follow_ups_appointment ON medicuria_schedule.follow_ups(cell_id,facility_id,appointment_id) WHERE appointment_id IS NOT NULL;

CREATE FUNCTION medicuria_schedule.follow_up_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm02_follow_up_delete_denied' USING ERRCODE='23514';END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'OPEN' OR NEW.version<>1 THEN RAISE EXCEPTION 'm02_follow_up_intake_denied' USING ERRCODE='23514';END IF;
  RETURN NEW;
 END IF;
 IF NEW.version<>OLD.version+1 OR OLD.status<>'OPEN'
  OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.patient_ref,NEW.requested_by,NEW.created_at)
     IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.patient_ref,OLD.requested_by,OLD.created_at)
  OR (OLD.appointment_id IS NOT NULL AND NEW.appointment_id IS DISTINCT FROM OLD.appointment_id) THEN
  RAISE EXCEPTION 'm02_follow_up_transition_denied' USING ERRCODE='23514';END IF;
 -- A linked appointment must be for the same patient.
 IF NEW.appointment_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM medicuria_schedule.appointments a WHERE a.cell_id=NEW.cell_id
    AND a.facility_id=NEW.facility_id AND a.id=NEW.appointment_id AND a.patient_ref=NEW.patient_ref) THEN
  RAISE EXCEPTION 'm02_follow_up_wrong_patient' USING ERRCODE='23514';END IF;
 NEW.updated_at:=clock_timestamp();
 RETURN NEW;
END $f$;
CREATE TRIGGER m02_follow_up_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_schedule.follow_ups
 FOR EACH ROW EXECUTE FUNCTION medicuria_schedule.follow_up_guard();
REVOKE ALL ON FUNCTION medicuria_schedule.follow_up_guard() FROM PUBLIC;

ALTER TABLE medicuria_schedule.follow_ups ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_schedule.follow_ups FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_schedule.follow_ups FROM PUBLIC;
CREATE POLICY hospital_scope ON medicuria_schedule.follow_ups TO medicuria_schedule_runtime USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK(cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT,UPDATE ON medicuria_schedule.follow_ups TO medicuria_schedule_runtime;
COMMIT;
