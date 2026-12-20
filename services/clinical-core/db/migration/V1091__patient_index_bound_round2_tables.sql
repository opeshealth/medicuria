-- Bind patient_id on round-2 patient tables to the patient index (PatientReferenceIntegrityPgIntegrationTest).
-- NOT VALID first, then VALIDATE, so the rows already stored are checked without a long exclusive lock.
ALTER TABLE adt_fluid_balance_entries ADD CONSTRAINT adt_fluid_balance_entries_patient_fk FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id) NOT VALID;
ALTER TABLE death_confirmations ADD CONSTRAINT death_confirmations_patient_fk FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id) NOT VALID;
ALTER TABLE imaging_critical_alerts ADD CONSTRAINT imaging_critical_alerts_patient_fk FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id) NOT VALID;
ALTER TABLE maternity_labours ADD CONSTRAINT maternity_labours_patient_fk FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id) NOT VALID;
ALTER TABLE medication_dose_effect_checks ADD CONSTRAINT medication_dose_effect_checks_patient_fk FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id) NOT VALID;
ALTER TABLE nursing_handover_stability_marks ADD CONSTRAINT nursing_handover_stability_marks_patient_fk FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id) NOT VALID;
ALTER TABLE adt_fluid_balance_entries VALIDATE CONSTRAINT adt_fluid_balance_entries_patient_fk;
ALTER TABLE death_confirmations VALIDATE CONSTRAINT death_confirmations_patient_fk;
ALTER TABLE imaging_critical_alerts VALIDATE CONSTRAINT imaging_critical_alerts_patient_fk;
ALTER TABLE maternity_labours VALIDATE CONSTRAINT maternity_labours_patient_fk;
ALTER TABLE medication_dose_effect_checks VALIDATE CONSTRAINT medication_dose_effect_checks_patient_fk;
ALTER TABLE nursing_handover_stability_marks VALIDATE CONSTRAINT nursing_handover_stability_marks_patient_fk;
