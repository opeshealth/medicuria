-- Undo of V1993: only an index, no data.
BEGIN;
DROP INDEX IF EXISTS medicuria_operations.m19_charges_open;
COMMIT;
