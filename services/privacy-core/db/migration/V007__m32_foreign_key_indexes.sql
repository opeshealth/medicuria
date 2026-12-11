-- MEDICURIA V007: an index for each foreign key whose referencing columns had none (6 indexes on 5 tables).
-- Without one, every lookup of the child rows of a parent, and every check PostgreSQL makes when a parent row is updated or deleted,
-- reads the whole child table. The 0 indexes of the order, result, admission, encounter, medication, laboratory and billing tables come first.
-- Columns are in the order the foreign key declares them. A key that an index of this file already leads with is not indexed twice.
-- Plain CREATE INDEX IF NOT EXISTS, not CONCURRENTLY: the migration runner applies a file inside one transaction, where CONCURRENTLY is
-- refused. Each build therefore blocks writes (not reads) to its table until this file commits: apply it in a quiet period.
-- No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
CREATE INDEX IF NOT EXISTS fkx_directives_cell_id_facility_id_proof_id ON medicuria_privacy.directives (cell_id, facility_id, proof_id);
CREATE INDEX IF NOT EXISTS fkx_directives_cell_id_facility_id_superseded_by ON medicuria_privacy.directives (cell_id, facility_id, superseded_by);
CREATE INDEX IF NOT EXISTS fkx_disclosures_cell_id_facility_id_directive_id ON medicuria_privacy.disclosures (cell_id, facility_id, directive_id);
CREATE INDEX IF NOT EXISTS fkx_erasure_requests_cell_id_facility_id_policy_id ON medicuria_privacy.erasure_requests (cell_id, facility_id, policy_id);
CREATE INDEX IF NOT EXISTS fkx_evidence_requests_cell_id_facility_id_proof_id ON medicuria_privacy.evidence_requests (cell_id, facility_id, proof_id);
CREATE INDEX IF NOT EXISTS fkx_outbox_cell_id_facility_id_event_id ON medicuria_privacy.outbox (cell_id, facility_id, event_id);
COMMIT;
