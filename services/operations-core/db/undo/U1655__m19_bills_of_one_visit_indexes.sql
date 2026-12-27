-- Undo of V1655: only indexes, no data.
BEGIN;
DROP INDEX IF EXISTS medicuria_operations.m19_bi_encounter;
DROP INDEX IF EXISTS medicuria_operations.m19_bi_patient;
DROP INDEX IF EXISTS medicuria_operations.m19_bi_charge;
COMMIT;
