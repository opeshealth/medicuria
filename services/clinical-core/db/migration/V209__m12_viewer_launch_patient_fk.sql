-- V209 - M12 imaging: every viewer launch names a patient that exists in the master index (PatientReferenceIntegrity).
-- A launch is written from an imaging request of the same patient, so existing rows already point at real patients; the constraint fails the
-- migration loudly if one does not, rather than hiding it. Patients are never deleted (merge marks the source and keeps it), so a merge or its
-- reversal does not break this key; launches are short-lived audit rows and stay filed under the patient they were issued for (NOT_RECORDS).
ALTER TABLE imaging_viewer_launches
 ADD CONSTRAINT imaging_viewer_launches_patient_fkey FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id);
CREATE INDEX imaging_viewer_launches_patient_idx ON imaging_viewer_launches (tenant_id, patient_id);
