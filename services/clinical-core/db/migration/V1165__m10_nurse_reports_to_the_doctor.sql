-- MEDICURIA V1165 - M10: one shared record for everything a nurse reports to the doctor on duty (3-nurse.html: "Call the doctor",
-- "Tell the doctor and hold", "Tell the doctor now", "Cannot do"). Additive, authority-free (R1165 holds grants and policies).
--  * nurse_doctor_reports: what was reported, about whom, by whom. Append-only. Written in one transaction with its hash-chained audit row and
--    the outbox event nursing_report.raised (ids and the kind only); NurseDoctorReportRelay hands that event to M37, which reaches the doctor.
--  * nurse_doctor_report_deliveries: one row when M37 has accepted the message. Until then the nurse's screen says the doctor was not reached.
-- source_id is the record the report is about: the death report, the dose, or the medicine order. It can be another module's id, so it is no
-- foreign key. The records themselves stay where they are (nurse_death_reports, medication_dose_records, medication_dose_effect_checks).
BEGIN;

CREATE TABLE nurse_doctor_reports (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 report_id uuid NOT NULL,
 command_id uuid NOT NULL,
 kind text NOT NULL CHECK (kind IN ('DEATH','DOSE_NOT_GIVEN','SIDE_EFFECT','WARD_CONCERN','VITAL_SIGN','ORDER_NOT_DONE')),
 patient_id uuid NOT NULL,
 encounter_id uuid,
 source_id uuid,
 outcome text CHECK (outcome IS NULL OR outcome ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 reason_code text CHECK (reason_code IS NULL OR reason_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 subject varchar(200) CHECK (subject IS NULL OR length(btrim(subject)) >= 1),
 note varchar(2000) CHECK (note IS NULL OR length(btrim(note)) >= 1),
 -- the prescriber when the hospital's setting sends medicine reports to them; NULL = the doctor on duty
 recipient_id uuid,
 -- when it happened: the time a death was found, the time the dose was recorded; otherwise the time of the report
 happened_at timestamptz NOT NULL,
 reported_by uuid NOT NULL,
 reported_at timestamptz NOT NULL,
 recorded_by uuid NOT NULL,
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 PRIMARY KEY (tenant_id, facility_id, report_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CHECK (kind NOT IN ('DEATH','DOSE_NOT_GIVEN','SIDE_EFFECT','ORDER_NOT_DONE') OR source_id IS NOT NULL),
 CHECK (kind NOT IN ('DOSE_NOT_GIVEN','ORDER_NOT_DONE') OR reason_code IS NOT NULL),
 CHECK (kind NOT IN ('DEATH','WARD_CONCERN') OR note IS NOT NULL)
);
CREATE INDEX nurse_doctor_reports_patient_idx ON nurse_doctor_reports(tenant_id, patient_id, facility_id, reported_at);

CREATE TABLE nurse_doctor_report_deliveries (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 report_id uuid NOT NULL,
 event_id uuid NOT NULL,
 -- the M37 message; NULL when M37 answered that it already holds the message of this event
 message_id uuid,
 delivered_at timestamptz NOT NULL,
 recorded_by uuid NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, report_id),
 FOREIGN KEY (tenant_id, facility_id, report_id) REFERENCES nurse_doctor_reports(tenant_id, facility_id, report_id)
);
CREATE UNIQUE INDEX nurse_doctor_report_deliveries_message_uq ON nurse_doctor_report_deliveries(tenant_id, facility_id, message_id) WHERE message_id IS NOT NULL;

CREATE FUNCTION nurse_doctor_reports_frozen() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN RAISE EXCEPTION 'reports to the doctor are append-only' USING ERRCODE = '23514'; END $guard$;
CREATE TRIGGER nurse_doctor_reports_frozen BEFORE UPDATE OR DELETE ON nurse_doctor_reports FOR EACH ROW EXECUTE FUNCTION nurse_doctor_reports_frozen();
CREATE TRIGGER nurse_doctor_report_deliveries_frozen BEFORE UPDATE OR DELETE ON nurse_doctor_report_deliveries FOR EACH ROW EXECUTE FUNCTION nurse_doctor_reports_frozen();

ALTER TABLE nurse_doctor_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE nurse_doctor_reports FORCE ROW LEVEL SECURITY;
ALTER TABLE nurse_doctor_report_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE nurse_doctor_report_deliveries FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nurse_doctor_reports, nurse_doctor_report_deliveries FROM PUBLIC;
REVOKE ALL ON FUNCTION nurse_doctor_reports_frozen() FROM PUBLIC;

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
