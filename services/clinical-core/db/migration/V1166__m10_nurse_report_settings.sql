-- MEDICURIA V1166 - M10: who receives what a nurse reports to the doctor (V1165), and which doses not given are reported. Facility settings
-- (registers/facility-settings.d/nurse-doctor-reports.json), append-only versions like V1153. Without a row the defaults apply; they follow
-- the drawing (3-nurse.html: the doctor on duty is called; every dose not given is told to the doctor).
--   receiver       ON_DUTY (default): the role of m37.doctorOnDutyRole. PRESCRIBER_FOR_MEDICINES: a dose not given, a side effect and a medicine
--                  order that cannot be done go to the prescriber; everything else still goes to the doctor on duty.
--   dose_not_given ALL (default), HELD_ONLY or OFF. A death, a side effect and a worry the nurse sends are always reported.
--   late_limit     in hours: an older "dose not given" event is no longer sent as if it were new (first start after an upgrade, or after a
--                  long outage). The dose record itself is never affected.
BEGIN;

CREATE TABLE nurse_doctor_report_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version > 0),
 command_id uuid NOT NULL,
 receiver text NOT NULL CHECK (receiver IN ('ON_DUTY','PRESCRIBER_FOR_MEDICINES')),
 dose_not_given text NOT NULL CHECK (dose_not_given IN ('ALL','HELD_ONLY','OFF')),
 late_limit integer NOT NULL CHECK (late_limit BETWEEN 1 AND 168),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE FUNCTION nurse_doctor_report_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN RAISE EXCEPTION 'nurse report settings are append-only' USING ERRCODE = '23514'; END $guard$;
CREATE TRIGGER nurse_doctor_report_settings_guard BEFORE UPDATE OR DELETE ON nurse_doctor_report_settings FOR EACH ROW EXECUTE FUNCTION nurse_doctor_report_settings_guard();
ALTER TABLE nurse_doctor_report_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE nurse_doctor_report_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nurse_doctor_report_settings FROM PUBLIC;
REVOKE ALL ON FUNCTION nurse_doctor_report_settings_guard() FROM PUBLIC;

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
