-- M19 V1284: the work reception sends reaches the cashier desk and the queue (drawings 1 and 4).
-- 1. m19_patient_arrivals (V1279) also keeps "Insurance card checked", at both consultation fee charge points, so the clearance answer can let that
--    patient into the queue (M19 setting insurance_checked_clears_queue). Rows already stored read false: they were stored before the fact was kept.
--    The table stays append-only with its forced row-level security; its SELECT and INSERT grants are table-wide and cover the new column.
-- 2. The cashier desk now lists posted charges that are on no invoice yet and is read every few seconds: a partial index keeps that read small.
-- Additive only: no row, constraint, policy or grant is changed.
-- Rollback: DROP INDEX medicuria_operations.m19_charges_posted; ALTER TABLE medicuria_operations.m19_patient_arrivals DROP COLUMN insurance_checked;
BEGIN;
ALTER TABLE medicuria_operations.m19_patient_arrivals ADD COLUMN IF NOT EXISTS insurance_checked boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS m19_charges_posted ON medicuria_operations.m19_charges(cell_id,facility_id,account_id) WHERE status='POSTED';
COMMIT;
