-- MEDICURIA V451 - M03 triage lists at hospital volume: which patients of a facility may have open triage work.
-- Additive only, authority-free (grants and policies in db/runtime-authority/R451). Identifiers and one timestamp ONLY: no clinical content.
-- Before this index a facility triage list had to ask the case table one patient at a time (a patient-scoped read each) across the whole
-- registry, so its cost grew with every registered patient. The list now reads this small table once and then reads only the patients named in it.
-- A row means "this patient MAY have open work". It is written in the same transaction as the case row and removed only when no open case remains;
-- it never decides what a clinician sees: every listed patient is still read under its own patient scope and access evidence.
CREATE TABLE medicuria_triage_open_patients (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (tenant_id, facility_id, patient_id)
);
-- Existing cases that can appear on a list (done before row-level security is forced, as the migration owner).
INSERT INTO medicuria_triage_open_patients (tenant_id, facility_id, patient_id)
 SELECT DISTINCT tenant_id, facility_id, patient_id FROM medicuria_triage_secure_cases_quarantine WHERE open_work
 ON CONFLICT DO NOTHING;
ALTER TABLE medicuria_triage_open_patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_triage_open_patients FORCE ROW LEVEL SECURITY;
-- Attach the M39 cell write fence (V145) to the new table, as V212 and V218 do.
DO $fence$
BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM public.m39_attach_cell_write_fence(); END IF;
END $fence$;
