-- M01 reception "Patients" list: GET /api/v1/clinical/patients?order=recent reads this facility's registrations
-- newest first (patient_registration_audit.recorded_at DESC, patient_id DESC) with keyset paging.
-- This index serves that order inside one tenant and facility, so the first page does not sort the whole table.
CREATE INDEX IF NOT EXISTS ix_patient_registration_audit_recent
 ON patient_registration_audit (tenant_id, facility_id, recorded_at DESC, patient_id DESC);
