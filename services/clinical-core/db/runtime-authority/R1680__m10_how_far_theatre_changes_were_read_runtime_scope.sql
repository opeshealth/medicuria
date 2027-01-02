-- MEDICURIA R1680 (runtime-authority overlay) - M10, up to when theatre's changes were read (V1680): the runtime role reads the row of its own hospital,
-- writes it the first time and moves it forward. Apply AFTER V1680 and before the service. Safe to apply again.
BEGIN;
DO $guard$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1680';
 END IF;
END $guard$;
DROP POLICY IF EXISTS m10_theatre_reads_select ON nursing_theatre_change_reads;
CREATE POLICY m10_theatre_reads_select ON nursing_theatre_change_reads FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
DROP POLICY IF EXISTS m10_theatre_reads_insert ON nursing_theatre_change_reads;
CREATE POLICY m10_theatre_reads_insert ON nursing_theatre_change_reads FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
DROP POLICY IF EXISTS m10_theatre_reads_update ON nursing_theatre_change_reads;
CREATE POLICY m10_theatre_reads_update ON nursing_theatre_change_reads FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
GRANT SELECT,INSERT ON nursing_theatre_change_reads TO medicuria_clinical_runtime;
GRANT UPDATE (read_through) ON nursing_theatre_change_reads TO medicuria_clinical_runtime;
COMMIT;
