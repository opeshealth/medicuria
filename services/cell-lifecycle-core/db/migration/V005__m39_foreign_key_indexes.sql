-- MEDICURIA V005: an index for each foreign key whose referencing columns had none (9 indexes on 7 tables).
-- Without one, every lookup of the child rows of a parent, and every check PostgreSQL makes when a parent row is updated or deleted,
-- reads the whole child table. The 1 indexes of the order, result, admission, encounter, medication, laboratory and billing tables come first.
-- Columns are in the order the foreign key declares them. A key that an index of this file already leads with is not indexed twice.
-- Plain CREATE INDEX IF NOT EXISTS, not CONCURRENTLY: the migration runner applies a file inside one transaction, where CONCURRENTLY is
-- refused. Each build therefore blocks writes (not reads) to its table until this file commits: apply it in a quiet period.
-- No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
CREATE INDEX IF NOT EXISTS fkx_cell_fence_orders_cell_id_facility_id_target_cell ON medicuria_fleet.cell_fence_orders (cell_id, facility_id, target_cell);
CREATE INDEX IF NOT EXISTS fkx_migrations_cell_id_facility_id_route_id ON medicuria_fleet.migrations (cell_id, facility_id, route_id);
CREATE INDEX IF NOT EXISTS fkx_migrations_cell_id_facility_id_source_cell ON medicuria_fleet.migrations (cell_id, facility_id, source_cell);
CREATE INDEX IF NOT EXISTS fkx_migrations_cell_id_facility_id_target_cell ON medicuria_fleet.migrations (cell_id, facility_id, target_cell);
CREATE INDEX IF NOT EXISTS fkx_outbox_cell_id_facility_id_event_id ON medicuria_fleet.outbox (cell_id, facility_id, event_id);
CREATE INDEX IF NOT EXISTS fkx_qualifications_cell_id_facility_id_target_cell ON medicuria_fleet.qualifications (cell_id, facility_id, target_cell);
CREATE INDEX IF NOT EXISTS fkx_rollout_cells_cell_id_facility_id_target_cell ON medicuria_fleet.rollout_cells (cell_id, facility_id, target_cell);
CREATE INDEX IF NOT EXISTS fkx_rollouts_cell_id_facility_id_manifest_id ON medicuria_fleet.rollouts (cell_id, facility_id, manifest_id);
CREATE INDEX IF NOT EXISTS fkx_routes_cell_id_facility_id_target_cell ON medicuria_fleet.routes (cell_id, facility_id, target_cell);
COMMIT;
