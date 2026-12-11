-- MEDICURIA V008: an index for each foreign key whose referencing columns had none (6 indexes on 3 tables).
-- Without one, every lookup of the child rows of a parent, and every check PostgreSQL makes when a parent row is updated or deleted,
-- reads the whole child table. The 0 indexes of the order, result, admission, encounter, medication, laboratory and billing tables come first.
-- Columns are in the order the foreign key declares them. A key that an index of this file already leads with is not indexed twice.
-- Plain CREATE INDEX IF NOT EXISTS, not CONCURRENTLY: the migration runner applies a file inside one transaction, where CONCURRENTLY is
-- refused. Each build therefore blocks writes (not reads) to its table until this file commits: apply it in a quiet period.
-- No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
CREATE INDEX IF NOT EXISTS fkx_evidence_requests_cell_id_facility_id_proof_id ON medicuria_referral.evidence_requests (cell_id, facility_id, proof_id);
CREATE INDEX IF NOT EXISTS fkx_referral_escalations_cell_id_facility_id_referral_id ON medicuria_referral.referral_escalations (cell_id, facility_id, referral_id);
CREATE INDEX IF NOT EXISTS fkx_referrals_cell_id_facility_id_consent_proof_id ON medicuria_referral.referrals (cell_id, facility_id, consent_proof_id);
CREATE INDEX IF NOT EXISTS fkx_referrals_cell_id_facility_id_followup_proof_id ON medicuria_referral.referrals (cell_id, facility_id, followup_proof_id);
CREATE INDEX IF NOT EXISTS fkx_referrals_cell_id_facility_id_handover_proof_id ON medicuria_referral.referrals (cell_id, facility_id, handover_proof_id);
CREATE INDEX IF NOT EXISTS fkx_referrals_cell_id_facility_id_receiving_proof_id ON medicuria_referral.referrals (cell_id, facility_id, receiving_proof_id);
COMMIT;
