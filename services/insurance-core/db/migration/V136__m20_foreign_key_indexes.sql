-- MEDICURIA V136: an index for each foreign key whose referencing columns had none (12 indexes on 8 tables).
-- Without one, every lookup of the child rows of a parent, and every check PostgreSQL makes when a parent row is updated or deleted,
-- reads the whole child table. The 0 indexes of the order, result, admission, encounter, medication, laboratory and billing tables come first.
-- Columns are in the order the foreign key declares them. A key that an index of this file already leads with is not indexed twice.
-- Plain CREATE INDEX IF NOT EXISTS, not CONCURRENTLY: the migration runner applies a file inside one transaction, where CONCURRENTLY is
-- refused. Each build therefore blocks writes (not reads) to its table until this file commits: apply it in a quiet period.
-- No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
CREATE INDEX IF NOT EXISTS fkx_adjudications_cell_id_facility_id_claim_id_claim_version ON medicuria_insurance.adjudications (cell_id, facility_id, claim_id, claim_version);
CREATE INDEX IF NOT EXISTS fkx_appeals_cell_id_facility_id_adjudication_id ON medicuria_insurance.appeals (cell_id, facility_id, adjudication_id);
CREATE INDEX IF NOT EXISTS fkx_appeals_cell_id_facility_id_claim_id ON medicuria_insurance.appeals (cell_id, facility_id, claim_id);
CREATE INDEX IF NOT EXISTS fkx_authorizations_cell_id_facility_id_coverage_id ON medicuria_insurance.authorizations (cell_id, facility_id, coverage_id);
CREATE INDEX IF NOT EXISTS fkx_authorizations_cell_id_facility_id_eligibility_id ON medicuria_insurance.authorizations (cell_id, facility_id, eligibility_id);
CREATE INDEX IF NOT EXISTS fkx_authorizations_cell_id_facility_id_payer_id ON medicuria_insurance.authorizations (cell_id, facility_id, payer_id);
CREATE INDEX IF NOT EXISTS fkx_claim_relay_cell_id_facility_id_claim_id ON medicuria_insurance.claim_relay (cell_id, facility_id, claim_id);
CREATE INDEX IF NOT EXISTS fkx_claim_validations_cell_id_facility_id_claim_id_cla_d475d3e3 ON medicuria_insurance.claim_validations (cell_id, facility_id, claim_id, claim_version);
CREATE INDEX IF NOT EXISTS fkx_claims_cell_id_facility_id_coverage_id ON medicuria_insurance.claims (cell_id, facility_id, coverage_id);
CREATE INDEX IF NOT EXISTS fkx_claims_cell_id_facility_id_payer_id ON medicuria_insurance.claims (cell_id, facility_id, payer_id);
CREATE INDEX IF NOT EXISTS fkx_coverages_cell_id_facility_id_payer_id ON medicuria_insurance.coverages (cell_id, facility_id, payer_id);
CREATE INDEX IF NOT EXISTS fkx_eligibility_checks_cell_id_facility_id_coverage_id ON medicuria_insurance.eligibility_checks (cell_id, facility_id, coverage_id);
COMMIT;
