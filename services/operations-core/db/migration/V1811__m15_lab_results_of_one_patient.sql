-- MEDICURIA V1811 (M15, additive): the laboratory results of one patient are read directly (GET lab-results?patientRef=). Index only. Undo: U1811.
BEGIN;
SET LOCAL lock_timeout='10s';
CREATE INDEX IF NOT EXISTS blood_lab_results_patient ON medicuria_operations.blood_lab_results(cell_id,facility_id,patient_ref,recorded_at DESC);
COMMIT;
