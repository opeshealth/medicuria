-- Undo of V1630, only with the earlier clinical service running. The doctor named on the ward stays in responsible_doctor_id; only the note of who the
-- visit answered to at that moment is lost, and the earlier service never shows it.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE adt_stay_details DROP COLUMN IF EXISTS visit_doctor_then;
COMMIT;
