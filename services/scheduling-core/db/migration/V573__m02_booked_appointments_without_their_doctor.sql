-- MEDICURIA M02 V573: a shift is taken back, or a doctor is on approved leave, suspended or gone, and patients are still booked.
-- 1. staff_absences: what HR's shift-authority feed says about days a person is not there. No reason and no kind of leave. A row that HR no
--    longer reports is ended, never removed.
-- 2. appointment_staff_gaps: which booked appointments reception was already told about, so one absence gives one message. The list on the
--    page is worked out on reading, so an appointment that was moved, or whose doctor is back, leaves it by itself.
-- 3. desk_notices: the message to reception, written in the same transaction and handed to the notification service afterwards. It holds a
--    number of appointments only: no patient, no doctor, no reason.
-- Nothing here cancels or moves an appointment. Additive; undo is U573.
BEGIN;
CREATE TABLE medicuria_schedule.staff_absences(
 id uuid NOT NULL,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 staff_ref uuid NOT NULL,
 kind varchar(8) NOT NULL CHECK(kind IN('LEAVE','STOPPED')),
 from_day date NOT NULL,to_day date,                              -- hospital days, both included; no last day while the person is stopped
 ended_at timestamptz,
 first_seen_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,id),
 CHECK(to_day IS NULL OR to_day>=from_day),CHECK(kind='STOPPED' OR to_day IS NOT NULL)
);
CREATE INDEX m02_staff_absences_of ON medicuria_schedule.staff_absences(cell_id,facility_id,staff_ref) WHERE ended_at IS NULL;

CREATE TABLE medicuria_schedule.appointment_staff_gaps(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,appointment_id uuid NOT NULL,slot_id uuid NOT NULL,
 noticed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,appointment_id,slot_id),
 FOREIGN KEY(cell_id,facility_id,appointment_id) REFERENCES medicuria_schedule.appointments(cell_id,facility_id,id)
);
CREATE TRIGGER m02_appointment_staff_gaps_append_only BEFORE UPDATE OR DELETE ON medicuria_schedule.appointment_staff_gaps
 FOR EACH ROW EXECUTE FUNCTION medicuria_schedule.audit_immutable();

CREATE TABLE medicuria_schedule.desk_notices(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 appointments int NOT NULL CHECK(appointments>0),
 state varchar(8) NOT NULL DEFAULT 'WAITING' CHECK(state IN('WAITING','SENT','REFUSED')),
 attempts int NOT NULL DEFAULT 0 CHECK(attempts>=0),
 next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),closed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((state='WAITING')=(closed_at IS NULL))
);
CREATE INDEX m02_desk_notices_due ON medicuria_schedule.desk_notices(cell_id,facility_id,next_attempt_at) WHERE state='WAITING';

DO $policy$ DECLARE rel text;BEGIN
 FOREACH rel IN ARRAY ARRAY['staff_absences','appointment_staff_gaps','desk_notices']
 LOOP
  EXECUTE format('ALTER TABLE medicuria_schedule.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_schedule.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_schedule.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY hospital_scope ON medicuria_schedule.%I TO medicuria_schedule_runtime USING
  (cell_id::text=current_setting(''medicuria.cell'',true) AND facility_id::text=current_setting(''medicuria.facility'',true))
  WITH CHECK(cell_id::text=current_setting(''medicuria.cell'',true) AND facility_id::text=current_setting(''medicuria.facility'',true))',rel);
 END LOOP;
END $policy$;
GRANT SELECT,INSERT ON medicuria_schedule.staff_absences,medicuria_schedule.appointment_staff_gaps,medicuria_schedule.desk_notices TO medicuria_schedule_runtime;
GRANT UPDATE(from_day,to_day,ended_at,updated_at) ON medicuria_schedule.staff_absences TO medicuria_schedule_runtime;
GRANT UPDATE(state,attempts,next_attempt_at,closed_at) ON medicuria_schedule.desk_notices TO medicuria_schedule_runtime;

DO $fence$
BEGIN
 IF to_regprocedure('medicuria_schedule_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_schedule_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
