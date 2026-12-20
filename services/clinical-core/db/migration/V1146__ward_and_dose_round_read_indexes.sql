-- MEDICURIA V1146: indexes for the ward stay screen and the nurse medication round reads.
-- Plain CREATE INDEX IF NOT EXISTS inside one transaction: each build blocks writes (not reads) to its table until commit; apply in a quiet
-- period. Every index leads with the tenant/cell and facility columns that the row-level security policies add. No table, column, row,
-- constraint, policy or grant is changed. Safe to apply again.
BEGIN;
-- StayDetails: ward rounds of one stay, newest first (WHERE encounter_id ORDER BY recorded_at DESC LIMIT 100); only ward/bed indexes existed.
CREATE INDEX IF NOT EXISTS ward_rounds_encounter_recent ON ward_rounds (tenant_id, facility_id, encounter_id, recorded_at DESC);
-- DoseAdministrationJdbc: dose records in a time window (recorded_at >= ? AND < ? ORDER BY recorded_at LIMIT ?); only patient/occurred_at existed.
CREATE INDEX IF NOT EXISTS medication_dose_records_recorded_idx ON medication_dose_records (tenant_id, facility_id, recorded_at);
COMMIT;
