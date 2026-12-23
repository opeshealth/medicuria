-- MEDICURIA R1380 (runtime-authority overlay) - the hospital patient number (V1380) for medicuria_clinical_runtime. Apply straight AFTER V1380.
-- Own tenant and facility only. The numbers are read and added, never changed; the count may only go up (guard of V1380).
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1380';
 END IF;
END $guard$;
DROP POLICY IF EXISTS m01_patient_number_select ON patient_hospital_numbers;
CREATE POLICY m01_patient_number_select ON patient_hospital_numbers FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
DROP POLICY IF EXISTS m01_patient_number_insert ON patient_hospital_numbers;
CREATE POLICY m01_patient_number_insert ON patient_hospital_numbers FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
DROP POLICY IF EXISTS m01_patient_number_count_select ON patient_number_counters;
CREATE POLICY m01_patient_number_count_select ON patient_number_counters FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
DROP POLICY IF EXISTS m01_patient_number_count_insert ON patient_number_counters;
CREATE POLICY m01_patient_number_count_insert ON patient_number_counters FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
DROP POLICY IF EXISTS m01_patient_number_count_update ON patient_number_counters;
CREATE POLICY m01_patient_number_count_update ON patient_number_counters FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
GRANT SELECT,INSERT ON patient_hospital_numbers TO medicuria_clinical_runtime;
GRANT SELECT,INSERT ON patient_number_counters TO medicuria_clinical_runtime;
GRANT UPDATE (last_value) ON patient_number_counters TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION patient_number_text(text,integer,bigint) TO medicuria_clinical_runtime;
COMMIT;
