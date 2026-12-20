-- MEDICURIA V561: an index for each foreign key added since the last foreign key index file whose referencing columns had none (7 indexes on 7 tables).
-- Without one, every lookup of the child rows of a parent, and every check PostgreSQL makes when a parent row is updated or deleted,
-- reads the whole child table. Columns are in the order the foreign key declares them.
-- Plain CREATE INDEX IF NOT EXISTS, not CONCURRENTLY: the file is applied inside one transaction. Each build blocks writes (not reads)
-- to its table until it commits: apply it in a quiet period. No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
CREATE INDEX IF NOT EXISTS fkx_counselling_records_cell_id_facility_id_dispense_id ON medicuria_pharmacy.counselling_records (cell_id, facility_id, dispense_id);
CREATE INDEX IF NOT EXISTS fkx_medication_review_decisions_cell_id_facility_id_dispense_id ON medicuria_pharmacy.medication_review_decisions (cell_id, facility_id, dispense_id);
CREATE INDEX IF NOT EXISTS fkx_order_holds_cell_id_facility_id_dispense_id ON medicuria_pharmacy.order_holds (cell_id, facility_id, dispense_id);
CREATE INDEX IF NOT EXISTS fkx_order_questions_cell_id_facility_id_dispense_id ON medicuria_pharmacy.order_questions (cell_id, facility_id, dispense_id);
CREATE INDEX IF NOT EXISTS fkx_stock_count_lines_cell_id_facility_id_batch_id ON medicuria_pharmacy.stock_count_lines (cell_id, facility_id, batch_id);
CREATE INDEX IF NOT EXISTS fkx_stock_ledger_cell_id_facility_id_transfer_id ON medicuria_pharmacy.stock_ledger (cell_id, facility_id, transfer_id);
CREATE INDEX IF NOT EXISTS fkx_stock_transfers_cell_id_facility_id_batch_id ON medicuria_pharmacy.stock_transfers (cell_id, facility_id, batch_id);
COMMIT;
