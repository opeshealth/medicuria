-- MEDICURIA V502 - five tables named a patient by bare uuid; bind them to the patient register like every other table that names one.
-- consultation_queue_entries, consultation_arrivals, consultation_audit (M03), medicuria_triage_open_patients (M03) and ward_rounds (M04)
-- were added after V030 pinned the rule ("a patient_id references patient_master_index with the tenant-qualified key") and missed it;
-- consultation_held_requests and consultation_queue_calls, their neighbours, already follow it. The application already refuses an unknown
-- patient before it writes any of these rows (M01 existence gate for triage, the patient facts read for the queue, the active bed
-- assignment for a round), so this changes no accepted request: the database now insists on what the code already checked.
--  - consultation_arrivals.patient_id and consultation_audit.patient_id stay nullable (a self check-in before identification, an audit
--    row about a point or a question); a NULL is not checked.
--  - One index per new key, columns in the key's order, named as V499 names them.
-- No row, column, policy or grant is changed. Authority-free: no R file.
-- Before applying on a database with data, this must return no row (it does on the demo and live copies checked 2026-12-12):
--   SELECT 1 FROM <table> x WHERE x.patient_id IS NOT NULL AND NOT EXISTS
--    (SELECT 1 FROM patient_master_index m WHERE m.tenant_id=x.tenant_id AND m.patient_id=x.patient_id);
-- If it does, ADD CONSTRAINT fails and nothing is applied. Each ALTER briefly blocks writes to its table while existing rows are checked.
-- Rollback: ALTER TABLE <table> DROP CONSTRAINT <table>_patient_fk; DROP INDEX fkx_<table>_tenant_id_patient_id; (for each of the five).
BEGIN;
ALTER TABLE consultation_queue_entries ADD CONSTRAINT consultation_queue_entries_patient_fk
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id);
ALTER TABLE consultation_arrivals ADD CONSTRAINT consultation_arrivals_patient_fk
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id);
ALTER TABLE consultation_audit ADD CONSTRAINT consultation_audit_patient_fk
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id);
ALTER TABLE medicuria_triage_open_patients ADD CONSTRAINT medicuria_triage_open_patients_patient_fk
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id);
ALTER TABLE public.ward_rounds ADD CONSTRAINT ward_rounds_patient_fk
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id);
CREATE INDEX IF NOT EXISTS fkx_consultation_queue_entries_tenant_id_patient_id ON consultation_queue_entries (tenant_id, patient_id);
CREATE INDEX IF NOT EXISTS fkx_consultation_arrivals_tenant_id_patient_id ON consultation_arrivals (tenant_id, patient_id);
CREATE INDEX IF NOT EXISTS fkx_consultation_audit_tenant_id_patient_id ON consultation_audit (tenant_id, patient_id);
CREATE INDEX IF NOT EXISTS fkx_medicuria_triage_open_patients_tenant_id_patient_id ON medicuria_triage_open_patients (tenant_id, patient_id);
CREATE INDEX IF NOT EXISTS fkx_ward_rounds_tenant_id_patient_id ON public.ward_rounds (tenant_id, patient_id);
COMMIT;
