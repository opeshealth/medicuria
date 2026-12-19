-- V602: a nurse's report of a death to the doctor (drawn 3-nurse Inpatients "Report a death to the doctor": patient,
-- time found, what was seen, colleague present). Only a doctor confirms a death (V518 death_confirmations); this row
-- keeps the nurse's observations and an outbox event (nursing_death.reported) asks M37 to call the doctor on duty.
-- Append-only.
BEGIN;

CREATE TABLE nurse_death_reports(
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 report_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 found_at timestamptz NOT NULL,
 observations varchar(2000) NOT NULL CHECK (length(btrim(observations)) BETWEEN 1 AND 2000),
 colleague_present varchar(160) NOT NULL CHECK (length(btrim(colleague_present)) BETWEEN 2 AND 160),
 reported_by uuid NOT NULL,
 reported_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 PRIMARY KEY (tenant_id, facility_id, report_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CHECK (found_at <= reported_at + interval '5 minutes')
);
CREATE INDEX nurse_death_reports_patient_idx ON nurse_death_reports(tenant_id, facility_id, patient_id, reported_at);

CREATE FUNCTION nurse_death_reports_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'death reports are append-only' USING ERRCODE='23514'; END $$;
CREATE TRIGGER nurse_death_reports_frozen BEFORE UPDATE OR DELETE ON nurse_death_reports FOR EACH ROW EXECUTE FUNCTION nurse_death_reports_frozen();

ALTER TABLE nurse_death_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE nurse_death_reports FORCE ROW LEVEL SECURITY;

COMMIT;
