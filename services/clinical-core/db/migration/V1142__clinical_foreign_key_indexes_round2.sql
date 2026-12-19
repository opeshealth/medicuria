-- MEDICURIA V1142: an index for each foreign key added since the last foreign key index file whose referencing columns had none (26 indexes on 22 tables).
-- Without one, every lookup of the child rows of a parent, and every check PostgreSQL makes when a parent row is updated or deleted,
-- reads the whole child table. Columns are in the order the foreign key declares them.
-- Plain CREATE INDEX IF NOT EXISTS, not CONCURRENTLY: the file is applied inside one transaction. Each build blocks writes (not reads)
-- to its table until it commits: apply it in a quiet period. No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
CREATE INDEX IF NOT EXISTS fkx_adt_discharge_plan_lines_tenant_id_patient_id ON adt_discharge_plan_lines (tenant_id, patient_id);
CREATE INDEX IF NOT EXISTS fkx_adt_fluid_balance_entries_tenant_id_facility_id_co_173c88ac ON adt_fluid_balance_entries (tenant_id, facility_id, corrects_entry_id);
CREATE INDEX IF NOT EXISTS fkx_adt_fluid_balance_entries_tenant_id_patient_id ON adt_fluid_balance_entries (tenant_id, patient_id);
CREATE INDEX IF NOT EXISTS fkx_adt_stay_details_tenant_id_patient_id ON adt_stay_details (tenant_id, patient_id);
CREATE INDEX IF NOT EXISTS fkx_adt_ward_observation_settings_tenant_id_facility_i_817b0182 ON adt_ward_observation_settings (tenant_id, facility_id, refers_version);
CREATE INDEX IF NOT EXISTS fkx_chart_openings_against_portal_choice_tenant_id_fac_87bf9eb6 ON chart_openings_against_portal_choice (tenant_id, facility_id, choice_event_id);
CREATE INDEX IF NOT EXISTS fkx_consultation_patient_calls_tenant_id_patient_id ON consultation_patient_calls (tenant_id, patient_id);
CREATE INDEX IF NOT EXISTS fkx_death_confirmations_tenant_id_patient_id ON death_confirmations (tenant_id, patient_id);
CREATE INDEX IF NOT EXISTS fkx_imaging_critical_alerts_tenant_id_facility_id_request_id ON imaging_critical_alerts (tenant_id, facility_id, request_id);
CREATE INDEX IF NOT EXISTS fkx_imaging_critical_alerts_tenant_id_patient_id ON imaging_critical_alerts (tenant_id, patient_id);
CREATE INDEX IF NOT EXISTS fkx_imaging_repeat_rejects_tenant_id_facility_id_request_id ON imaging_repeat_rejects (tenant_id, facility_id, request_id);
CREATE INDEX IF NOT EXISTS fkx_incident_reports_tenant_id_facility_id_unit_id ON incident_reports (tenant_id, facility_id, unit_id);
CREATE INDEX IF NOT EXISTS fkx_incident_reports_tenant_id_patient_id ON incident_reports (tenant_id, patient_id);
CREATE INDEX IF NOT EXISTS fkx_m03_emergency_known_arrivals_tenant_id_patient_id ON m03_emergency_known_arrivals (tenant_id, patient_id);
CREATE INDEX IF NOT EXISTS fkx_maternity_labours_tenant_id_facility_id_pregnancy_id ON maternity_labours (tenant_id, facility_id, pregnancy_id);
CREATE INDEX IF NOT EXISTS fkx_maternity_labours_tenant_id_patient_id ON maternity_labours (tenant_id, patient_id);
CREATE INDEX IF NOT EXISTS fkx_maternity_newborn_confirmations_tenant_id_facility_291f1782 ON maternity_newborn_confirmations (tenant_id, facility_id, tag_check_id);
CREATE INDEX IF NOT EXISTS fkx_maternity_newborn_tag_checks_tenant_id_facility_id_fa3bf261 ON maternity_newborn_tag_checks (tenant_id, facility_id, newborn_id);
CREATE INDEX IF NOT EXISTS fkx_maternity_pregnancies_tenant_id_patient_id ON maternity_pregnancies (tenant_id, patient_id);
CREATE INDEX IF NOT EXISTS fkx_medication_dose_effect_checks_tenant_id_patient_id ON medication_dose_effect_checks (tenant_id, patient_id);
CREATE INDEX IF NOT EXISTS fkx_nurse_death_reports_tenant_id_patient_id ON nurse_death_reports (tenant_id, patient_id);
CREATE INDEX IF NOT EXISTS fkx_nursing_handover_notes_tenant_id_facility_id_ward_id ON nursing_handover_notes (tenant_id, facility_id, ward_id);
CREATE INDEX IF NOT EXISTS fkx_nursing_handover_stability_marks_tenant_id_patient_id ON nursing_handover_stability_marks (tenant_id, patient_id);
CREATE INDEX IF NOT EXISTS fkx_nursing_handovers_tenant_id_facility_id_ward_batch_id ON nursing_handovers (tenant_id, facility_id, ward_batch_id);
CREATE INDEX IF NOT EXISTS fkx_ward_task_rule_events_tenant_id_facility_id_rule_id ON ward_task_rule_events (tenant_id, facility_id, rule_id);
CREATE INDEX IF NOT EXISTS fkx_ward_transfer_details_tenant_id_patient_id ON ward_transfer_details (tenant_id, patient_id);
COMMIT;
