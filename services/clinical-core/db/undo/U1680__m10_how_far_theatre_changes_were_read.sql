-- Undo of V1680, only with the earlier clinical service running: it reads the last 24 hours and does not know this table. No record of care is lost.
BEGIN;
SET LOCAL lock_timeout='10s';
DROP TABLE IF EXISTS nursing_theatre_change_reads;
DROP FUNCTION IF EXISTS nursing_theatre_change_reads_guard();
COMMIT;
