-- MEDICURIA V025 - M05 structured encounter diagnoses: coded, clinician-entered, with explicit certainty, provenance and an append-only
-- revision chain. Diagnoses are NEVER inferred or suggested by the system (source is always CLINICIAN_ENTERED); a correction supersedes a row,
-- it never overwrites it. Additive; authority-free like V001-V024 (grants and policies live in db/runtime-authority/R005).
-- No terminology validation is implied: codes are checked for shape only (the M30 terminology service is the authority for meaning).

CREATE TABLE encounter_diagnoses (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 diagnosis_id uuid NOT NULL,
 command_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 code_system text NOT NULL CHECK (code_system IN ('ICD-10','ICD-11','SNOMED-CT','LOCAL')),
 code text NOT NULL CHECK (code ~ '^[A-Za-z0-9][A-Za-z0-9.\-]{0,31}$'),
 display text NOT NULL CHECK (length(btrim(display)) BETWEEN 1 AND 200),
 certainty text NOT NULL CHECK (certainty IN ('CONFIRMED','PROVISIONAL','SUSPECTED','RULED_OUT')),
 diagnosis_role text NOT NULL CHECK (diagnosis_role IN ('PRIMARY','SECONDARY','COMPLICATION')),
 differential_of uuid,
 status text NOT NULL CHECK (status IN ('ACTIVE','SUPERSEDED','ENTERED_IN_ERROR')),
 source text NOT NULL CHECK (source = 'CLINICIAN_ENTERED'),
 supersedes_id uuid,
 evidence_note_ref uuid,
 error_reason text CHECK (error_reason IS NULL OR error_reason ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 closed_by uuid,
 closed_at timestamptz,
 PRIMARY KEY (tenant_id, facility_id, diagnosis_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 FOREIGN KEY (tenant_id, facility_id, differential_of) REFERENCES encounter_diagnoses(tenant_id, facility_id, diagnosis_id),
 FOREIGN KEY (tenant_id, facility_id, supersedes_id) REFERENCES encounter_diagnoses(tenant_id, facility_id, diagnosis_id),
 CHECK ((status = 'ACTIVE') = (closed_at IS NULL AND closed_by IS NULL)),
 CHECK ((status = 'ENTERED_IN_ERROR') = (error_reason IS NOT NULL)),
 CHECK (differential_of IS NULL OR certainty = 'SUSPECTED'),
 CHECK (differential_of IS DISTINCT FROM diagnosis_id AND supersedes_id IS DISTINCT FROM diagnosis_id)
);
-- At most one live primary diagnosis per encounter; a live code is recorded once per encounter.
CREATE UNIQUE INDEX diagnosis_one_active_primary ON encounter_diagnoses(tenant_id, facility_id, encounter_id) WHERE status = 'ACTIVE' AND diagnosis_role = 'PRIMARY';
CREATE UNIQUE INDEX diagnosis_one_active_code ON encounter_diagnoses(tenant_id, facility_id, encounter_id, code_system, code) WHERE status = 'ACTIVE';
CREATE INDEX diagnosis_patient_idx ON encounter_diagnoses(tenant_id, patient_id, recorded_at);
ALTER TABLE encounter_diagnoses ENABLE ROW LEVEL SECURITY;
ALTER TABLE encounter_diagnoses FORCE ROW LEVEL SECURITY;
REVOKE ALL ON encounter_diagnoses FROM PUBLIC;

-- Content is immutable. Only the closing columns may change, once, from ACTIVE; nothing is ever deleted.
CREATE FUNCTION encounter_diagnoses_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'diagnoses are never deleted' USING ERRCODE = '23514'; END IF;
 IF OLD.status <> 'ACTIVE' THEN RAISE EXCEPTION 'a closed diagnosis is final' USING ERRCODE = '23514'; END IF;
 IF NEW.status = 'ACTIVE' OR
    ROW(NEW.tenant_id,NEW.facility_id,NEW.diagnosis_id,NEW.command_id,NEW.encounter_id,NEW.patient_id,NEW.code_system,NEW.code,NEW.display,NEW.certainty,NEW.diagnosis_role,NEW.differential_of,NEW.source,NEW.supersedes_id,NEW.evidence_note_ref,NEW.recorded_by,NEW.recorded_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.diagnosis_id,OLD.command_id,OLD.encounter_id,OLD.patient_id,OLD.code_system,OLD.code,OLD.display,OLD.certainty,OLD.diagnosis_role,OLD.differential_of,OLD.source,OLD.supersedes_id,OLD.evidence_note_ref,OLD.recorded_by,OLD.recorded_at) THEN
  RAISE EXCEPTION 'diagnosis content is immutable; supersede it instead' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER encounter_diagnoses_guard BEFORE UPDATE OR DELETE ON encounter_diagnoses FOR EACH ROW EXECUTE FUNCTION encounter_diagnoses_guard();
