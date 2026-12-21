-- MEDICURIA V1157 - M03 reception arrivals (drawing 4-reception.html: Arrivals "Came by", Appointments "Arrived", check-in point "Team").
-- 1. New arrival channel APPOINTMENT: a person whose clinic appointment (M02) was marked Arrived. The arrival names the appointment and the
--    patient it was booked for (expected_patient_id), but patient_id stays empty until reception confirms who the person is, exactly like a QR or
--    desk arrival. Both references come from the M02 API; no M02 table is read. One live arrival per appointment, so a second press or a retry
--    after a lost reply never gives a second number.
-- 2. consultation_arrival_settings: per facility, append-only versions (author, time, reason), like consultation_display_settings (V1154).
--    appointment_points: {"<M02 resource code>": "<check-in point code>"}, setting m03.reception.appointmentPoints, install default empty: until a
--      service is mapped, reception is asked for the point.
--    staff_on_duty_only: setting m03.checkInPoints.staffOnDutyOnly, install default true as drawn ("Only staff on duty today are listed").
--    Without a row the defaults apply.
-- 3. Pay later needs an emergency visit (drawing 4-reception.html, Confirm identity): the database refuses the identification too. The check is on
--    the identification step only, so rows recorded before this version can still move on. The V1152 emergency deferral rule is unchanged.
-- Additive: the previous version keeps running (it never writes the new columns, and channel is read as text). Grants and policies: R1157.
-- Rollback (only while no APPOINTMENT arrival exists): DROP TABLE consultation_arrival_settings; DROP FUNCTION consultation_arrival_settings_guard();
--   DROP TRIGGER consultation_arrivals_pay_later_visit ON consultation_arrivals; DROP FUNCTION consultation_arrivals_pay_later_visit();
--   ALTER TABLE consultation_arrivals DROP COLUMN appointment_id, DROP COLUMN expected_patient_id; restore the V484 channel check.
BEGIN;

ALTER TABLE consultation_arrivals DROP CONSTRAINT consultation_arrivals_channel_check;
ALTER TABLE consultation_arrivals
 ADD CONSTRAINT consultation_arrivals_channel_check CHECK (channel IN ('SELF','GATE','TRIAGE','APPOINTMENT')),
 ADD COLUMN appointment_id uuid,
 ADD COLUMN expected_patient_id uuid,
 ADD CONSTRAINT consultation_arrivals_appointment_channel
  CHECK ((channel = 'APPOINTMENT') = (appointment_id IS NOT NULL) AND (channel = 'APPOINTMENT') = (expected_patient_id IS NOT NULL));
CREATE UNIQUE INDEX consultation_arrivals_live_appointment ON consultation_arrivals (tenant_id, facility_id, appointment_id)
 WHERE appointment_id IS NOT NULL AND state <> 'CANCELLED';

CREATE FUNCTION consultation_arrivals_pay_later_visit() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 RAISE EXCEPTION 'pay later needs an emergency visit' USING ERRCODE = '23514';
END $guard$;
REVOKE ALL ON FUNCTION consultation_arrivals_pay_later_visit() FROM PUBLIC;
CREATE TRIGGER consultation_arrivals_pay_later_visit BEFORE UPDATE ON consultation_arrivals FOR EACH ROW
 WHEN (OLD.state = 'AWAITING_IDENTITY' AND NEW.state = 'REGISTERED' AND NEW.payment_intent = 'EMERGENCY_PAY_LATER' AND NEW.visit_type IS DISTINCT FROM 'EMERGENCY')
 EXECUTE FUNCTION consultation_arrivals_pay_later_visit();

CREATE TABLE consultation_arrival_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version > 0),
 command_id uuid NOT NULL,
 appointment_points jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(appointment_points) = 'object' AND length(appointment_points::text) <= 12000),
 staff_on_duty_only boolean NOT NULL DEFAULT true,
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
-- Append-only, and every mapped code is a check-in point of the same facility (the Java service checks the same rule).
CREATE FUNCTION consultation_arrival_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'arrival settings are append-only' USING ERRCODE = '23514'; END IF;
 IF EXISTS (SELECT 1 FROM jsonb_each(NEW.appointment_points) m
   WHERE m.key !~ '^[A-Z][A-Z0-9_]{1,63}$' OR jsonb_typeof(m.value) <> 'string'
    OR NOT EXISTS (SELECT 1 FROM consultation_points p WHERE p.tenant_id = NEW.tenant_id AND p.facility_id = NEW.facility_id AND p.code = (m.value #>> '{}'))) THEN
  RAISE EXCEPTION 'appointment points must name a check-in point of this facility' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER consultation_arrival_settings_guard BEFORE INSERT OR UPDATE OR DELETE ON consultation_arrival_settings
 FOR EACH ROW EXECUTE FUNCTION consultation_arrival_settings_guard();
ALTER TABLE consultation_arrival_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE consultation_arrival_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON consultation_arrival_settings FROM PUBLIC;
REVOKE ALL ON FUNCTION consultation_arrival_settings_guard() FROM PUBLIC;

-- M39 cell write fence on the new table (same idempotent call as V484 and V1155).
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;

COMMIT;
