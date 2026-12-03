-- MEDICURIA V211 - M01 administrative sex on the registered identity. Forward-only; V005 and V023 are not edited.
-- Coded as HL7 FHIR AdministrativeGender (male, female, other, unknown). It is an administrative value used for identification and for
-- exchange (DICOM PatientSex, HL7 PID-8), not a clinical or gender-identity statement. Existing rows have no recorded value, so they read as
-- 'unknown' rather than an invented one. The superseded state keeps its value as the current one did.
-- Rollback while no value other than 'unknown' is stored: ALTER TABLE ... DROP COLUMN administrative_sex on both tables.
BEGIN;
ALTER TABLE patient_registration_demographics ADD COLUMN administrative_sex text NOT NULL DEFAULT 'unknown'
 CONSTRAINT patient_registration_demographics_administrative_sex_check CHECK (administrative_sex IN ('male','female','other','unknown'));
ALTER TABLE patient_demographic_history ADD COLUMN administrative_sex text NOT NULL DEFAULT 'unknown'
 CONSTRAINT patient_demographic_history_administrative_sex_check CHECK (administrative_sex IN ('male','female','other','unknown'));
COMMIT;
