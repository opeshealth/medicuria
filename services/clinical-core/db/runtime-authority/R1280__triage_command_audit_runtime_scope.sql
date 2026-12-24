-- MEDICURIA R1280 (runtime-authority overlay) - the triage command audit (V1280) for medicuria_clinical_runtime. Apply AFTER V1280, R035 and R051.
-- Add only, for the tenant, facility and patient of the transaction and in the person's own name. No reading, no change, no removal.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1280';
 END IF;
END $guard$;
DROP POLICY IF EXISTS triage_command_audit_insert ON triage_command_audit;
CREATE POLICY triage_command_audit_insert ON triage_command_audit FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid AND actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT INSERT ON triage_command_audit TO medicuria_clinical_runtime;
COMMIT;
