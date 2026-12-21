-- MEDICURIA V1163 - M04 admission request details (2-doctor.html "Admit a patient": Ward, Reason; 14-wards-maternity.html "Waiting for a bed":
-- Patient, Ward asked, Reason). The encounter's request_admission command keeps the reason inside the encrypted case, so the admissions desk
-- and the ward could not see which ward was asked or why. This table keeps the two things that travel with the request.
-- Additive, authority-free (R1163 holds grants and policies). Append-only, one row per entry: the table is its own history (author, time,
-- command id) and the latest row of an encounter is current. Each entry writes clinical_outbox 'admission.request_recorded' (references only)
-- in the same transaction. Idempotent by command_id. It approves nothing: a second person still approves the admission.
CREATE TABLE admission_request_details (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 revision integer NOT NULL CHECK (revision BETWEEN 1 AND 100000),
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 ward_asked_id uuid,
 reason text NOT NULL CHECK (reason = btrim(reason) AND length(reason) BETWEEN 1 AND 1000),
 content_digest text NOT NULL CHECK (content_digest ~ '^[0-9a-f]{64}$'),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, encounter_id, revision),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 FOREIGN KEY (tenant_id, facility_id, ward_asked_id) REFERENCES ward_units(tenant_id, facility_id, ward_id)
);
CREATE INDEX admission_request_details_patient ON admission_request_details (tenant_id, patient_id);
CREATE INDEX admission_request_details_ward ON admission_request_details (tenant_id, facility_id, ward_asked_id);
ALTER TABLE admission_request_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE admission_request_details FORCE ROW LEVEL SECURITY;
REVOKE ALL ON admission_request_details FROM PUBLIC;

CREATE FUNCTION admission_request_details_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'admission request details are append-only' USING ERRCODE = '23514'; END IF;
 IF NEW.revision <> COALESCE((SELECT max(d.revision) FROM admission_request_details d WHERE d.tenant_id = NEW.tenant_id AND d.facility_id = NEW.facility_id AND d.encounter_id = NEW.encounter_id), 0) + 1 THEN
  RAISE EXCEPTION 'admission request details revision must advance by one' USING ERRCODE = '40001';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER admission_request_details_guard BEFORE INSERT OR UPDATE OR DELETE ON admission_request_details FOR EACH ROW EXECUTE FUNCTION admission_request_details_guard();
REVOKE ALL ON FUNCTION admission_request_details_guard() FROM PUBLIC;

-- The new table is covered by the M39 cell write fence (V145), same idempotent attach call as V1155.
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
