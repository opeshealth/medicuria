-- MEDICURIA R1697 (runtime-authority overlay) - M05, records of the former system (V1697): the runtime role reads the rows of its own facility. It cannot
-- add, change or delete one. Apply straight after V1697. Safe to apply again.
BEGIN;
DO $guard$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1697';
 END IF;
END $guard$;
DROP POLICY IF EXISTS m05_former_clinical_records_select ON former_clinical_records;
CREATE POLICY m05_former_clinical_records_select ON former_clinical_records FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
GRANT SELECT ON former_clinical_records TO medicuria_clinical_runtime;
COMMIT;
