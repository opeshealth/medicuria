-- Undo of V1930: only indexes, no data.
BEGIN;
DROP INDEX IF EXISTS medicuria_operations.m19_print_documents_newest;
DROP INDEX IF EXISTS medicuria_operations.m19_journals_newest;
DROP INDEX IF EXISTS medicuria_operations.stock_temperature_readings_newest;
COMMIT;
