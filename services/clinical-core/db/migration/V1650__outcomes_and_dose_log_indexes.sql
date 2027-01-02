-- MEDICURIA V1650 (M04, M12): an index for three reads that went through a whole growing table each time.
--  * encounter_outcomes waiting for a confirmation, oldest first (AdtWorkflowJdbc). Few rows wait, but every stay that ever ended was read to find them.
--  * encounter_outcomes confirmed in a period (AdtWorkflowJdbc, ward register counts, statistics).
--  * imaging_acquisitions: the dose log, newest first (ImagingJdbc). An ultrasound gives no dose and is not in that list.
-- Plain CREATE INDEX IF NOT EXISTS, as in V499: each build blocks writes to its table until the commit, for a moment on tables of this size.
-- No table, row, constraint, policy or grant is changed. Safe to apply again. Undo: db/undo/U1650__outcomes_and_dose_log_indexes.sql
BEGIN;
SET LOCAL lock_timeout = '10s';
CREATE INDEX IF NOT EXISTS encounter_outcomes_waiting ON encounter_outcomes (tenant_id, facility_id, proposed_at, outcome_id) WHERE status = 'PROPOSED';
CREATE INDEX IF NOT EXISTS encounter_outcomes_confirmed ON encounter_outcomes (tenant_id, facility_id, confirmed_at) WHERE status = 'CONFIRMED';
CREATE INDEX IF NOT EXISTS imaging_acquisitions_dose_log ON imaging_acquisitions (tenant_id, facility_id, performed_at DESC) WHERE modality_code <> 'US';
COMMIT;
