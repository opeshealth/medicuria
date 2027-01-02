-- Undo of V1650: only indexes, no data.
BEGIN;
DROP INDEX IF EXISTS encounter_outcomes_waiting;
DROP INDEX IF EXISTS encounter_outcomes_confirmed;
DROP INDEX IF EXISTS imaging_acquisitions_dose_log;
COMMIT;
