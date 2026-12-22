-- MEDICURIA V1212: an index for each clinical foreign key added since V499 whose referencing columns had none.
-- Without one, every check PostgreSQL makes when a parent row is updated or deleted reads the whole child table.
-- Plain CREATE INDEX IF NOT EXISTS, not CONCURRENTLY: the migration runner applies a file inside one transaction. The build blocks writes
-- (not reads) to its table until this file commits. No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
CREATE INDEX IF NOT EXISTS fkx_lab_analyser_messages_result ON lab_analyser_messages (tenant_id, facility_id, result_id);
CREATE INDEX IF NOT EXISTS fkx_lab_config_retirements_config ON lab_config_retirements (tenant_id, facility_id, config_id);
CREATE INDEX IF NOT EXISTS fkx_nursing_handovers_send ON nursing_handovers (tenant_id, facility_id, send_id, sender_id, receiver_id);
COMMIT;
