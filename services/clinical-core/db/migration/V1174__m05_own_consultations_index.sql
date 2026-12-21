-- MEDICURIA V1174 - M05 own consultations: an index for the reads that start from the clinician who signed.
-- The Consultations page lists the notes signed today, the consultations of the week and the paged history of the clinician's own
-- consultations, all by signer (note_signature_worklist_index, V218 and V513). Without this index each of them read every note of the
-- facility. Additive: no table, column, row, constraint, policy or grant is changed, so no runtime-authority file is needed.
-- Safe to apply again. The build blocks writes (not reads) to the table until it commits: apply it in a quiet period.
-- Rollback: DROP INDEX note_signature_worklist_signer.
BEGIN;
CREATE INDEX IF NOT EXISTS note_signature_worklist_signer ON note_signature_worklist_index (tenant_id, facility_id, signer_id, signed_at DESC, patient_id, encounter_id)
  WHERE signed_at IS NOT NULL;
COMMIT;
