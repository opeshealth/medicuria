-- MEDICURIA V207 - M01/M02 identity proof revocation when M01 merges a patient or reverses a merge. Forward-only; V172 is not edited.
-- A proof names one identity. Once that identity is merged into another, or a merge is reversed, a proof issued before the change no longer says who the
-- person is, so the decision that changes the identity also revokes every proof of it that has not expired, in the same transaction. Proofs stay append-only;
-- the revocation is its own append-only row. Rollback while no revocation exists: DROP TABLE patient_identity_proof_revocations.
BEGIN;
CREATE TABLE patient_identity_proof_revocations (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 proof_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 reason text NOT NULL CHECK (reason IN ('PATIENT_MERGED','MERGE_REVERSED')),
 command_id uuid NOT NULL,
 revoked_by uuid NOT NULL,
 revoked_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, proof_id),
 FOREIGN KEY (tenant_id, facility_id, proof_id) REFERENCES patient_identity_proofs(tenant_id, facility_id, proof_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id)
);
CREATE INDEX patient_identity_proof_revocations_patient_idx ON patient_identity_proof_revocations(tenant_id, patient_id, revoked_at);
CREATE TRIGGER patient_identity_proof_revocations_append_only BEFORE UPDATE OR DELETE ON patient_identity_proof_revocations FOR EACH ROW EXECUTE FUNCTION patient_identity_append_only();
ALTER TABLE patient_identity_proof_revocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_identity_proof_revocations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON patient_identity_proof_revocations FROM PUBLIC;
COMMIT;
