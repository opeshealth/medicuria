-- MEDICURIA V402: an index for each foreign key whose referencing columns had none (8 indexes on 8 tables).
-- Without one, every lookup of the child rows of a parent, and every check PostgreSQL makes when a parent row is updated or deleted,
-- reads the whole child table. The 0 indexes of the order, result, admission, encounter, medication, laboratory and billing tables come first.
-- Columns are in the order the foreign key declares them. A key that an index of this file already leads with is not indexed twice.
-- Plain CREATE INDEX IF NOT EXISTS, not CONCURRENTLY: the migration runner applies a file inside one transaction, where CONCURRENTLY is
-- refused. Each build therefore blocks writes (not reads) to its table until this file commits: apply it in a quiet period.
-- No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
CREATE INDEX IF NOT EXISTS fkx_dead_letters_cell_id_facility_id_message_id ON medicuria_integration.dead_letters (cell_id, facility_id, message_id);
CREATE INDEX IF NOT EXISTS fkx_delivery_attempts_cell_id_facility_id_message_id ON medicuria_integration.delivery_attempts (cell_id, facility_id, message_id);
CREATE INDEX IF NOT EXISTS fkx_delivery_schedules_cell_id_facility_id_message_id ON medicuria_integration.delivery_schedules (cell_id, facility_id, message_id);
CREATE INDEX IF NOT EXISTS fkx_developer_apps_cell_id_facility_id_api_product_id ON medicuria_integration.developer_apps (cell_id, facility_id, api_product_id);
CREATE INDEX IF NOT EXISTS fkx_event_types_cell_id_facility_id_mapping_version_id ON medicuria_integration.event_types (cell_id, facility_id, mapping_version_id);
CREATE INDEX IF NOT EXISTS fkx_messages_cell_id_facility_id_source_proof_id ON medicuria_integration.messages (cell_id, facility_id, source_proof_id);
CREATE INDEX IF NOT EXISTS fkx_partners_cell_id_facility_id_proof_id ON medicuria_integration.partners (cell_id, facility_id, proof_id);
CREATE INDEX IF NOT EXISTS fkx_replay_requests_cell_id_facility_id_message_id ON medicuria_integration.replay_requests (cell_id, facility_id, message_id);
COMMIT;
