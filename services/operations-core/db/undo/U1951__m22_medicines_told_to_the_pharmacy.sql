-- Undo of V1951: only an index.
BEGIN;
DROP INDEX medicuria_operations.outbox_medicines_to_tell;
COMMIT;
