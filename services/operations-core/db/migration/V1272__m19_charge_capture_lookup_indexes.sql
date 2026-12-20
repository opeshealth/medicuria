-- MEDICURIA V1272: indexes for the M19 charge capture worker's repeated lookups.
-- m19_charges by source record: each pricing attempt first checks for a charge already made for the record (ChargeCaptureService.charge);
-- the only existing unique key starts with account_id, so that check read every charge of the facility.
-- m19_billable_items by patient while UNPRICED: the patient-name refresh (patientsNeedingNames) unions these patients each run.
-- m19_billable_items CHARGED by kind: the consultation fee preparation runs each capture pass.
-- Plain CREATE INDEX IF NOT EXISTS inside one transaction; safe to apply again. No table, row, constraint, policy or grant is changed.
BEGIN;
CREATE INDEX IF NOT EXISTS m19_charges_source_idx ON medicuria_operations.m19_charges (cell_id, facility_id, source_kind, source_ref, created_at);
CREATE INDEX IF NOT EXISTS m19_bi_unpriced_patient ON medicuria_operations.m19_billable_items (cell_id, facility_id, patient_ref) WHERE status = 'UNPRICED';
-- Consultation fees waiting to be posted and drafted (ConsultationFeeService.prepare): CHARGED arrival items by time.
CREATE INDEX IF NOT EXISTS m19_bi_charged_kind ON medicuria_operations.m19_billable_items (cell_id, facility_id, source_kind, occurred_at) WHERE status = 'CHARGED';
COMMIT;
