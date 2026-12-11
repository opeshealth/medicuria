-- MEDICURIA V008: an index for each foreign key whose referencing columns had none (4 indexes on 4 tables).
-- Without one, every lookup of the child rows of a parent, and every check PostgreSQL makes when a parent row is updated or deleted,
-- reads the whole child table. The 0 indexes of the order, result, admission, encounter, medication, laboratory and billing tables come first.
-- Columns are in the order the foreign key declares them. A key that an index of this file already leads with is not indexed twice.
-- Plain CREATE INDEX IF NOT EXISTS, not CONCURRENTLY: the migration runner applies a file inside one transaction, where CONCURRENTLY is
-- refused. Each build therefore blocks writes (not reads) to its table until this file commits: apply it in a quiet period.
-- No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
CREATE INDEX IF NOT EXISTS fkx_conflicts_cell_id_facility_id_head_id ON medicuria_offline.conflicts (cell_id, facility_id, head_id);
CREATE INDEX IF NOT EXISTS fkx_devices_cell_id_facility_id_replaces_device_id ON medicuria_offline.devices (cell_id, facility_id, replaces_device_id);
CREATE INDEX IF NOT EXISTS fkx_outbox_cell_id_facility_id_event_id ON medicuria_offline.outbox (cell_id, facility_id, event_id);
CREATE INDEX IF NOT EXISTS fkx_ownership_transfers_cell_id_facility_id_head_id ON medicuria_offline.ownership_transfers (cell_id, facility_id, head_id);
COMMIT;
