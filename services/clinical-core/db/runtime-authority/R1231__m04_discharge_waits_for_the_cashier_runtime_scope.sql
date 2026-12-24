-- MEDICURIA R1231 (runtime-authority overlay) - a discharge waits for the cashier (V1231) for medicuria_clinical_runtime. Apply AFTER V1231.
-- SELECT and INSERT only: the checks are append-only, and the person named is always the signed-in person.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1231';
 END IF;
END $guard$;
CREATE POLICY discharge_payment_checks_select ON discharge_payment_checks FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY discharge_payment_checks_insert ON discharge_payment_checks FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND decided_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON discharge_payment_checks TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION bed_stay_has_care(uuid,uuid,uuid), bed_stay_death_recorded(uuid,uuid,uuid) TO medicuria_clinical_runtime;
COMMIT;
