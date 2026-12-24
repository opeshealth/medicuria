-- MEDICURIA R1388 (runtime-authority overlay) - the emergency mark of triage (V1388) for medicuria_clinical_runtime. Apply AFTER V1388.
-- Read for the facility, because laboratory, imaging and the medicines ask it; added only by the triage step of that patient. No change, no removal.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1388';
 END IF;
END $guard$;
CREATE POLICY triage_emergency_changes_select ON triage_emergency_changes FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY triage_emergency_changes_insert ON triage_emergency_changes FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid);
GRANT SELECT,INSERT ON triage_emergency_changes TO medicuria_clinical_runtime;
COMMIT;
