-- MEDICURIA V1300 - vaccines and growth of a child (23 December 2026). Additive, authority-free: grants and policies are in R1300.
-- 1. maternity_vaccine_calendar: the vaccine calendar the hospital follows, one dose per line, kept by administrators. It starts EMPTY: no schedule was
--    found in a published source that could be checked, so none is guessed. The screens say so and still record every dose given.
-- 2. maternity_child_vaccines: one dose given, with its batch number, or a dose copied from the child's vaccination card.
-- 3. maternity_child_measurements: weight, height and head size on a day. No reference curve and no judgement: only what was measured.
-- 4. maternity_child_record_marks: what is added later to a dose or a measurement: a reaction seen afterwards, or "entered in error". Nothing is edited.
-- Rows are append-only. The service writes the audit record and the outbox event in the same transaction (NursingDb.outbox).
BEGIN;
CREATE TABLE maternity_vaccine_calendar (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 vaccine text NOT NULL CHECK (vaccine = upper(btrim(vaccine)) AND length(vaccine) BETWEEN 2 AND 60),
 dose_number integer NOT NULL CHECK (dose_number BETWEEN 0 AND 20),
 version bigint NOT NULL CHECK (version >= 1),
 command_id uuid NOT NULL,
 due_age_days integer NOT NULL CHECK (due_age_days BETWEEN 0 AND 7300),
 in_use boolean NOT NULL,
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, vaccine, dose_number, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE TABLE maternity_child_vaccines (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 record_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 vaccine text NOT NULL CHECK (vaccine = upper(btrim(vaccine)) AND length(vaccine) BETWEEN 2 AND 60),
 dose_number integer NOT NULL CHECK (dose_number BETWEEN 0 AND 20),
 lot text CHECK (lot IS NULL OR (lot = btrim(lot) AND length(lot) BETWEEN 1 AND 60)),
 given_on date NOT NULL,
 next_due_on date,
 given_elsewhere boolean NOT NULL,
 note text CHECK (note IS NULL OR (note = btrim(note) AND length(note) BETWEEN 1 AND 1000)),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 PRIMARY KEY (tenant_id, facility_id, record_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 -- A dose given here names its batch: without it a recall cannot find the child.
 CHECK (given_elsewhere OR lot IS NOT NULL),
 CHECK (next_due_on IS NULL OR next_due_on > given_on)
);
CREATE INDEX maternity_child_vaccines_patient_idx ON maternity_child_vaccines(tenant_id, patient_id, given_on DESC);
CREATE INDEX maternity_child_vaccines_due_idx ON maternity_child_vaccines(tenant_id, facility_id, next_due_on) WHERE next_due_on IS NOT NULL;
CREATE TABLE maternity_child_measurements (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 record_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 measured_on date NOT NULL,
 -- The ranges only refuse a slip of the keyboard; they are not limits of health.
 weight_kg numeric(6,3) CHECK (weight_kg BETWEEN 0.2 AND 300),
 height_cm numeric(5,1) CHECK (height_cm BETWEEN 15 AND 250),
 head_cm numeric(4,1) CHECK (head_cm BETWEEN 10 AND 80),
 note text CHECK (note IS NULL OR (note = btrim(note) AND length(note) BETWEEN 1 AND 1000)),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 PRIMARY KEY (tenant_id, facility_id, record_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CHECK (weight_kg IS NOT NULL OR height_cm IS NOT NULL OR head_cm IS NOT NULL)
);
CREATE INDEX maternity_child_measurements_patient_idx ON maternity_child_measurements(tenant_id, patient_id, measured_on DESC);
CREATE TABLE maternity_child_record_marks (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 mark_id uuid NOT NULL,
 command_id uuid NOT NULL,
 record_id uuid NOT NULL,
 kind text NOT NULL CHECK (kind IN ('REACTION','ENTERED_IN_ERROR')),
 words text NOT NULL CHECK (words = btrim(words) AND length(words) BETWEEN 3 AND 1000),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, mark_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE INDEX maternity_child_record_marks_record_idx ON maternity_child_record_marks(tenant_id, facility_id, record_id);
-- One "entered in error" is enough; it is final.
CREATE UNIQUE INDEX maternity_child_record_marks_error_once ON maternity_child_record_marks(tenant_id, facility_id, record_id) WHERE kind = 'ENTERED_IN_ERROR';
-- The mark belongs to a dose or a measurement of this hospital; a reaction belongs to a dose. Runs with the caller's rights.
CREATE FUNCTION maternity_child_record_marks_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $g$
BEGIN
 IF EXISTS (SELECT 1 FROM maternity_child_vaccines v WHERE v.tenant_id = NEW.tenant_id AND v.facility_id = NEW.facility_id AND v.record_id = NEW.record_id) THEN
  RETURN NEW;
 END IF;
 IF NEW.kind = 'ENTERED_IN_ERROR' AND EXISTS (SELECT 1 FROM maternity_child_measurements m WHERE m.tenant_id = NEW.tenant_id AND m.facility_id = NEW.facility_id
    AND m.record_id = NEW.record_id) THEN
  RETURN NEW;
 END IF;
 RAISE EXCEPTION 'the mark names no dose or measurement it can belong to' USING ERRCODE = '23514';
END $g$;
CREATE TRIGGER maternity_child_record_marks_guard BEFORE INSERT ON maternity_child_record_marks FOR EACH ROW EXECUTE FUNCTION maternity_child_record_marks_guard();
REVOKE ALL ON FUNCTION maternity_child_record_marks_guard() FROM PUBLIC;
DO $t$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['maternity_vaccine_calendar','maternity_child_vaccines','maternity_child_measurements','maternity_child_record_marks'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION maternity_append_only_guard()', t||'_append_only', t);
 END LOOP;
END $t$;
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
