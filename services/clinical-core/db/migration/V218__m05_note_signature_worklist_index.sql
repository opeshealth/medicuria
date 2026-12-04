-- MEDICURIA V218 - M05 staff role home: notes awaiting a signature or co-signature. Additive only, authority-free (policies/grants in db/runtime-authority/R218).
-- Identifiers, a closed kind and timestamps ONLY: no note text, title, type or patient name. Those stay in the encrypted case aggregate.
-- One row per note, written in the same transaction as the case row (as encounter_worklist_index, V043). awaiting_actor is NULL when nobody needs to sign.
CREATE TABLE note_signature_worklist_index (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 note_id uuid NOT NULL,
 awaiting_actor uuid,
 kind text CHECK (kind IN ('SIGN','COSIGN')),
 revision bigint NOT NULL CHECK (revision >= 0),
 updated_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, note_id),
 CHECK ((awaiting_actor IS NULL) = (kind IS NULL)),
 FOREIGN KEY (tenant_id, facility_id, patient_id, encounter_id) REFERENCES medicuria_longitudinal_cases_quarantine (tenant_id, facility_id, patient_id, encounter_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index (tenant_id, patient_id)
);
CREATE INDEX note_signature_worklist_awaiting ON note_signature_worklist_index (tenant_id, facility_id, awaiting_actor, updated_at, note_id) WHERE awaiting_actor IS NOT NULL;
ALTER TABLE note_signature_worklist_index ENABLE ROW LEVEL SECURITY;
ALTER TABLE note_signature_worklist_index FORCE ROW LEVEL SECURITY;
-- Attach the M39 cell write fence (V145) to the new table, as V212 does.
DO $fence$
BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM public.m39_attach_cell_write_fence(); END IF;
END $fence$;
