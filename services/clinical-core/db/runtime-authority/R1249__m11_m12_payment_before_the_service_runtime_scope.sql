-- MEDICURIA R1249 (runtime-authority overlay) - payment before the test and the scan (V1249) for medicuria_clinical_runtime. Apply AFTER V1249.
-- SELECT and INSERT only: the checks are append-only, and the person named is always the signed-in person.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1249';
 END IF;
END $guard$;
CREATE POLICY service_payment_checks_select ON service_payment_checks FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY service_payment_checks_insert ON service_payment_checks FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND decided_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON service_payment_checks TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION patient_pays_later(uuid,uuid,uuid,timestamptz), patient_in_emergency(uuid,uuid,uuid,timestamptz), service_payment_checked(uuid,uuid,text,uuid) TO medicuria_clinical_runtime;
COMMIT;
