-- MEDICURIA R053 (runtime-authority overlay) - PLATFORM: lets the V053 registration hook (a trigger running with the registering caller's rights) and the writer helper's
-- lazy "ensure" create the INERT revision-1 row in scope. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off] Apply AFTER V053 and R051.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R053';
 END IF;
END $guard$;
CREATE POLICY m00_safety_insert ON patient_safety_state FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND safety_revision=1 AND last_writer_module IS NULL);
GRANT INSERT ON patient_safety_state TO medicuria_clinical_runtime;
COMMIT;
