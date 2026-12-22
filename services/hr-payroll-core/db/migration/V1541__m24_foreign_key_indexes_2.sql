-- MEDICURIA V1541: an index for each M24 foreign key added since V503 whose referencing columns had none.
-- Without one, every check PostgreSQL makes when a parent row is updated or deleted reads the whole child table.
-- Plain CREATE INDEX IF NOT EXISTS, not CONCURRENTLY: the migration runner applies a file inside one transaction. The build blocks writes
-- (not reads) to its table until this file commits. No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
CREATE INDEX IF NOT EXISTS fkx_leaving_access_orders_case ON medicuria_hr.leaving_access_orders (cell_id, facility_id, case_id);
COMMIT;
