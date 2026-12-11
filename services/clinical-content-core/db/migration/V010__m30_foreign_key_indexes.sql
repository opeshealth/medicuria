-- MEDICURIA V010: an index for each foreign key whose referencing columns had none (15 indexes on 11 tables).
-- Without one, every lookup of the child rows of a parent, and every check PostgreSQL makes when a parent row is updated or deleted,
-- reads the whole child table. The 1 indexes of the order, result, admission, encounter, medication, laboratory and billing tables come first.
-- Columns are in the order the foreign key declares them. A key that an index of this file already leads with is not indexed twice.
-- Plain CREATE INDEX IF NOT EXISTS, not CONCURRENTLY: the migration runner applies a file inside one transaction, where CONCURRENTLY is
-- refused. Each build therefore blocks writes (not reads) to its table until this file commits: apply it in a quiet period.
-- No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
CREATE INDEX IF NOT EXISTS fkx_facility_lab_selections_ref_code ON medicuria_content.facility_lab_selections (ref_code);
CREATE INDEX IF NOT EXISTS fkx_activations_cell_id_facility_id_previous_id ON medicuria_content.activations (cell_id, facility_id, previous_id);
CREATE INDEX IF NOT EXISTS fkx_approvals_cell_id_facility_id_package_id ON medicuria_content.approvals (cell_id, facility_id, package_id);
CREATE INDEX IF NOT EXISTS fkx_concept_mappings_cell_id_facility_id_source_versio_f071f4d9 ON medicuria_content.concept_mappings (cell_id, facility_id, source_version_id, source_code);
CREATE INDEX IF NOT EXISTS fkx_concept_mappings_cell_id_facility_id_target_versio_8aa39a89 ON medicuria_content.concept_mappings (cell_id, facility_id, target_version_id, target_code);
CREATE INDEX IF NOT EXISTS fkx_facility_imaging_selections_ref_code ON medicuria_content.facility_imaging_selections (ref_code);
CREATE INDEX IF NOT EXISTS fkx_facility_operations_selections_ref_code ON medicuria_content.facility_operations_selections (ref_code);
CREATE INDEX IF NOT EXISTS fkx_facility_stock_selections_cell_id_facility_id_form_80052f16 ON medicuria_content.facility_stock_selections (cell_id, facility_id, formulary_entry_id);
CREATE INDEX IF NOT EXISTS fkx_facility_stock_selections_ref_code ON medicuria_content.facility_stock_selections (ref_code);
CREATE INDEX IF NOT EXISTS fkx_formulary_entries_cell_id_facility_id_product_vers_da47fb67 ON medicuria_content.formulary_entries (cell_id, facility_id, product_version_id, product_code);
CREATE INDEX IF NOT EXISTS fkx_formulary_entries_cell_id_facility_id_supersedes_id ON medicuria_content.formulary_entries (cell_id, facility_id, supersedes_id);
CREATE INDEX IF NOT EXISTS fkx_governance_decisions_cell_id_facility_id_competency_id ON medicuria_content.governance_decisions (cell_id, facility_id, competency_id);
CREATE INDEX IF NOT EXISTS fkx_governance_decisions_cell_id_facility_id_submission_id ON medicuria_content.governance_decisions (cell_id, facility_id, submission_id);
CREATE INDEX IF NOT EXISTS fkx_outbox_cell_id_facility_id_event_id ON medicuria_content.outbox (cell_id, facility_id, event_id);
CREATE INDEX IF NOT EXISTS fkx_rule_packages_cell_id_facility_id_previous_id ON medicuria_content.rule_packages (cell_id, facility_id, previous_id);
COMMIT;
