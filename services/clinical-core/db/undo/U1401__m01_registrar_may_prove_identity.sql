-- MEDICURIA U1401 - takes V1401 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again; before U1399.
-- Proofs are facts and stay. The check of V172 returns for new proofs only (NOT VALID): one person may have proved an identity while the setting allowed it.
-- The two columns stay: the settings are append-only and say what the hospital had chosen. The earlier service does not read them.
-- The migrator's list (medicuria_migrator.applied) still names V1401 afterwards: remove that line by hand, or it will not be applied again.
BEGIN;
DROP TRIGGER IF EXISTS patient_identity_proofs_stamp ON patient_identity_proofs;
DROP FUNCTION IF EXISTS patient_identity_proof_stamp();
ALTER TABLE patient_identity_proofs DROP CONSTRAINT IF EXISTS patient_identity_proofs_second_person;
ALTER TABLE patient_identity_proofs ADD CONSTRAINT patient_identity_proofs_second_person CHECK (co_approved_by IS NOT NULL OR approved_by <> actor_id) NOT VALID;
COMMIT;
