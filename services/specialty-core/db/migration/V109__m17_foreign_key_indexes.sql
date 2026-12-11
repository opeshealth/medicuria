-- MEDICURIA V109: an index for each foreign key whose referencing columns had none (11 indexes on 8 tables).
-- Without one, every lookup of the child rows of a parent, and every check PostgreSQL makes when a parent row is updated or deleted,
-- reads the whole child table. The 1 indexes of the order, result, admission, encounter, medication, laboratory and billing tables come first.
-- Columns are in the order the foreign key declares them. A key that an index of this file already leads with is not indexed twice.
-- Plain CREATE INDEX IF NOT EXISTS, not CONCURRENTLY: the migration runner applies a file inside one transaction, where CONCURRENTLY is
-- refused. Each build therefore blocks writes (not reads) to its table until this file commits: apply it in a quiet period.
-- No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
CREATE INDEX IF NOT EXISTS fkx_order_links_owner_proof ON medicuria_specialty.order_links (owner_proof);
CREATE INDEX IF NOT EXISTS fkx_assessments_cell_id_facility_id_supersedes_id ON medicuria_specialty.assessments (cell_id, facility_id, supersedes_id);
CREATE INDEX IF NOT EXISTS fkx_episodes_cell_id_facility_id_pathway_id_package_co_7c2b8afd ON medicuria_specialty.episodes (cell_id, facility_id, pathway_id, package_code, definition_revision);
CREATE INDEX IF NOT EXISTS fkx_episodes_package_code_definition_revision ON medicuria_specialty.episodes (package_code, definition_revision);
CREATE INDEX IF NOT EXISTS fkx_episodes_referral_proof ON medicuria_specialty.episodes (referral_proof);
CREATE INDEX IF NOT EXISTS fkx_followups_cell_id_facility_id_episode_id ON medicuria_specialty.followups (cell_id, facility_id, episode_id);
CREATE INDEX IF NOT EXISTS fkx_package_activations_package_code_definition_revision ON medicuria_specialty.package_activations (package_code, definition_revision);
CREATE INDEX IF NOT EXISTS fkx_pathways_package_code_definition_revision ON medicuria_specialty.pathways (package_code, definition_revision);
CREATE INDEX IF NOT EXISTS fkx_typed_clinical_records_cell_id_facility_id_episode_id ON medicuria_specialty.typed_clinical_records (cell_id, facility_id, episode_id);
CREATE INDEX IF NOT EXISTS fkx_typed_episode_bindings_cell_id_facility_id_package_07f6a047 ON medicuria_specialty.typed_episode_bindings (cell_id, facility_id, package_code, definition_revision);
CREATE INDEX IF NOT EXISTS fkx_typed_episode_bindings_installation_id ON medicuria_specialty.typed_episode_bindings (installation_id);
COMMIT;
