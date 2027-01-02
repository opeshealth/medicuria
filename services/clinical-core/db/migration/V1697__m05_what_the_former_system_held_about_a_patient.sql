-- MEDICURIA V1697 - M05 (additive): what the hospital's former system held about a patient (owner request, 22 December 2026). One read-only table.
--  * These records are history. They are no encounter, order, result, dose or bill of Medicuria: nothing counts them, alerts on them or waits for them.
--  * One row for one record of the former system, with its kind, its own time and the patient. The kind decides which existing right opens it
--    (FormerRecords in the service). fields holds the values by name, lines the rows of a laboratory report (test, value, reference, remark).
--  * source_table and source_id say where the row comes from; the same source row cannot be loaded twice.
--  * Rows are written by the loader (database administrator) and never changed or deleted. The service only reads them (R1697), one patient at a time or the
--    laboratory register, and each reading is written to clinical_read_audit in the same transaction.
-- Record keeping, not a setting. Apply R1697 straight after this file, before the service. Undo: db/undo/U1697.
BEGIN;
CREATE TABLE former_clinical_records (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 record_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 kind text NOT NULL CHECK (kind IN ('VISIT','ADMISSION','NOTE','DIAGNOSIS','VITALS','PRESCRIPTION','DISPENSING','TREATMENT','PROCEDURE','LABORATORY','IMAGING','BIRTH','RELATIVE','PROFILE')),
 occurred_at timestamptz NOT NULL,
 title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 300),
 state text CHECK (state ~ '^[A-Z][A-Z_]{1,39}$'),
 visit_ref text CHECK (length(visit_ref) BETWEEN 1 AND 40),
 fields jsonb NOT NULL CHECK (jsonb_typeof(fields) = 'object'),
 lines jsonb CHECK (jsonb_typeof(lines) = 'array'),
 source_table text NOT NULL CHECK (source_table ~ '^[a-z][a-z0-9_]{1,62}$'),
 source_id text NOT NULL CHECK (length(source_id) BETWEEN 1 AND 60),
 loaded_by text NOT NULL CHECK (length(btrim(loaded_by)) BETWEEN 1 AND 120),
 loaded_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
 PRIMARY KEY (tenant_id, facility_id, record_id),
 UNIQUE (tenant_id, facility_id, source_table, source_id, kind),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id)
);
CREATE INDEX former_clinical_records_of_patient ON former_clinical_records(tenant_id, patient_id, kind, occurred_at DESC, record_id DESC);
CREATE INDEX former_clinical_records_laboratory ON former_clinical_records(tenant_id, facility_id, occurred_at DESC, record_id DESC) WHERE kind = 'LABORATORY';
ALTER TABLE former_clinical_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE former_clinical_records FORCE ROW LEVEL SECURITY;
REVOKE ALL ON former_clinical_records FROM PUBLIC;
COMMENT ON TABLE former_clinical_records IS 'What the former system of the hospital held about a patient; loaded once, read only, never changed';

CREATE FUNCTION former_clinical_records_fixed() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $guard$
BEGIN
 RAISE EXCEPTION 'records of the former system are never changed or deleted' USING ERRCODE = '23514';
END $guard$;
REVOKE ALL ON FUNCTION former_clinical_records_fixed() FROM PUBLIC;
CREATE TRIGGER former_clinical_records_fixed BEFORE UPDATE OR DELETE ON former_clinical_records FOR EACH ROW EXECUTE FUNCTION former_clinical_records_fixed();
CREATE TRIGGER former_clinical_records_kept BEFORE TRUNCATE ON former_clinical_records FOR EACH STATEMENT EXECUTE FUNCTION former_clinical_records_fixed();

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
