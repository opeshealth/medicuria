-- M01 V030: the review-decision table referenced a patient by bare uuid. Bind it to patient_master_index with the
-- tenant-qualified composite key every other M01/M04/M05/M06 table already uses. Additive; authority-free (no GRANT/POLICY).
-- The table is denied to every application role and holds no rows by design, so no backfill is needed.
-- The remaining bare patient_id columns are the QUARANTINED M02/M03/M04-M06 tables owned by other modules; they are
-- deliberately NOT altered here and are pinned by src/it/.../PatientReferenceIntegrityPgIntegrationTest.
ALTER TABLE patient_registration_review_decisions
 ADD CONSTRAINT patient_registration_review_patient_fk
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id);
