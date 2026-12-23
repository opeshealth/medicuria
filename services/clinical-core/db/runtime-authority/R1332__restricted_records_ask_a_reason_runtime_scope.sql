-- MEDICURIA R1332 (runtime-authority overlay) - restricted records (V1332) for medicuria_clinical_runtime. Apply AFTER V1332 and R1236.
-- Read and add only, for the tenant and facility of the transaction and in the person's own name. No change, no removal.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1332';
 END IF;
END $guard$;
DROP POLICY IF EXISTS restricted_record_marks_select ON restricted_record_marks;
CREATE POLICY restricted_record_marks_select ON restricted_record_marks FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
DROP POLICY IF EXISTS restricted_record_marks_insert ON restricted_record_marks;
CREATE POLICY restricted_record_marks_insert ON restricted_record_marks FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND set_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
DROP POLICY IF EXISTS restricted_record_openings_select ON restricted_record_openings;
CREATE POLICY restricted_record_openings_select ON restricted_record_openings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
DROP POLICY IF EXISTS restricted_record_openings_insert ON restricted_record_openings;
CREATE POLICY restricted_record_openings_insert ON restricted_record_openings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
DROP POLICY IF EXISTS restricted_record_settings_select ON restricted_record_settings;
CREATE POLICY restricted_record_settings_select ON restricted_record_settings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
DROP POLICY IF EXISTS restricted_record_settings_insert ON restricted_record_settings;
CREATE POLICY restricted_record_settings_insert ON restricted_record_settings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON restricted_record_marks, restricted_record_openings, restricted_record_settings TO medicuria_clinical_runtime;
COMMIT;
