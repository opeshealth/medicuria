-- MEDICURIA V800 - calls to patients (2-doctor.html, result review "Call the patient back": phone, message, Record).
-- Additive, authority-free (R800 holds grants and policies). Append-only, tenant and facility bound, FORCE row-level security.
-- One row per call attempt a clinician records: who called, when, the outcome, what was said, optionally the number dialled and what the
-- call was about. Never edited or deleted (a wrong record is followed by a new call record). The service writes the consultation_audit row
-- and a references-only clinical_outbox event (patient.call.recorded) in the same transaction. Idempotent by command_id.
CREATE TABLE consultation_patient_calls (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 call_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 outcome text NOT NULL CHECK (outcome IN ('REACHED','NO_ANSWER','MESSAGE_LEFT','WRONG_NUMBER')),
 message text CHECK (message IS NULL OR (message = btrim(message) AND length(message) BETWEEN 1 AND 1000 AND message !~ '[[:cntrl:]]')),
 regarding text CHECK (regarding IS NULL OR (regarding = btrim(regarding) AND length(regarding) BETWEEN 1 AND 200 AND regarding !~ '[[:cntrl:]]')),
 number_dialled text CHECK (number_dialled IS NULL OR number_dialled ~ '^[+0-9][0-9 ().-]{4,39}$'),
 content_digest text NOT NULL CHECK (content_digest ~ '^[0-9a-f]{64}$'),
 called_by uuid NOT NULL,
 called_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, call_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CHECK (outcome <> 'REACHED' OR message IS NOT NULL)
);
CREATE INDEX consultation_patient_calls_patient_idx ON consultation_patient_calls(tenant_id, facility_id, patient_id, called_at DESC);
ALTER TABLE consultation_patient_calls ENABLE ROW LEVEL SECURITY;
ALTER TABLE consultation_patient_calls FORCE ROW LEVEL SECURITY;
REVOKE ALL ON consultation_patient_calls FROM PUBLIC;

CREATE FUNCTION consultation_patient_calls_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'patient call records are append-only' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER consultation_patient_calls_guard BEFORE INSERT OR UPDATE OR DELETE ON consultation_patient_calls FOR EACH ROW EXECUTE FUNCTION consultation_patient_calls_guard();
REVOKE ALL ON FUNCTION consultation_patient_calls_guard() FROM PUBLIC;

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
