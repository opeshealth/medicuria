-- MEDICURIA R1691 (runtime-authority overlay) - M11, control levels that are not used any more (V1691): the runtime role reads and adds rows of its own
-- facility in the name of the person who acts, never changes one, and may call the function that names the failing levels.
-- Apply straight after V1691: without it a passing control is refused. Safe to apply again.
BEGIN;
DO $guard$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1691';
 END IF;
END $guard$;
DROP POLICY IF EXISTS m11_qc_level_retirement_select ON lab_qc_level_retirements;
CREATE POLICY m11_qc_level_retirement_select ON lab_qc_level_retirements FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
DROP POLICY IF EXISTS m11_qc_level_retirement_insert ON lab_qc_level_retirements;
CREATE POLICY m11_qc_level_retirement_insert ON lab_qc_level_retirements FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND retired_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON lab_qc_level_retirements TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION lab_qc_failed_levels(uuid,uuid,text) TO medicuria_clinical_runtime;
COMMIT;
