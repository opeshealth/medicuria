-- MEDICURIA V009: an index for each foreign key whose referencing columns had none (11 indexes on 7 tables).
-- Without one, every lookup of the child rows of a parent, and every check PostgreSQL makes when a parent row is updated or deleted,
-- reads the whole child table. The 4 indexes of the order, result, admission, encounter, medication, laboratory and billing tables come first.
-- Columns are in the order the foreign key declares them. A key that an index of this file already leads with is not indexed twice.
-- Plain CREATE INDEX IF NOT EXISTS, not CONCURRENTLY: the migration runner applies a file inside one transaction, where CONCURRENTLY is
-- refused. Each build therefore blocks writes (not reads) to its table until this file commits: apply it in a quiet period.
-- No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
CREATE INDEX IF NOT EXISTS fkx_dispense_exceptions_cell_id_facility_id_dispense_id ON medicuria_pharmacy.dispense_exceptions (cell_id, facility_id, dispense_id);
CREATE INDEX IF NOT EXISTS fkx_dispenses_cell_id_facility_id_batch_id ON medicuria_pharmacy.dispenses (cell_id, facility_id, batch_id);
CREATE INDEX IF NOT EXISTS fkx_dispenses_cell_id_facility_id_control_config_id ON medicuria_pharmacy.dispenses (cell_id, facility_id, control_config_id);
CREATE INDEX IF NOT EXISTS fkx_dispenses_cell_id_facility_id_substitution_id ON medicuria_pharmacy.dispenses (cell_id, facility_id, substitution_id);
CREATE INDEX IF NOT EXISTS fkx_handovers_cell_id_facility_id_exception_id ON medicuria_pharmacy.handovers (cell_id, facility_id, exception_id);
CREATE INDEX IF NOT EXISTS fkx_movement_requests_cell_id_facility_id_batch_id ON medicuria_pharmacy.movement_requests (cell_id, facility_id, batch_id);
CREATE INDEX IF NOT EXISTS fkx_movement_requests_cell_id_facility_id_reason_config_id ON medicuria_pharmacy.movement_requests (cell_id, facility_id, reason_config_id);
CREATE INDEX IF NOT EXISTS fkx_release_decisions_cell_id_facility_id_ticket_id ON medicuria_pharmacy.release_decisions (cell_id, facility_id, ticket_id);
CREATE INDEX IF NOT EXISTS fkx_stock_ledger_cell_id_facility_id_batch_id ON medicuria_pharmacy.stock_ledger (cell_id, facility_id, batch_id);
CREATE INDEX IF NOT EXISTS fkx_stock_ledger_cell_id_facility_id_movement_id ON medicuria_pharmacy.stock_ledger (cell_id, facility_id, movement_id);
CREATE INDEX IF NOT EXISTS fkx_substitution_approvals_cell_id_facility_id_order_ref ON medicuria_pharmacy.substitution_approvals (cell_id, facility_id, order_ref);
COMMIT;
