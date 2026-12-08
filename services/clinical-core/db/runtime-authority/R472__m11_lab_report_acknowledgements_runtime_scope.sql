-- MEDICURIA R472 (runtime-authority overlay) - M11 report acknowledgements: scoped policies and least-privilege grants for medicuria_clinical_runtime.
BEGIN;
CREATE POLICY m11_repack_select ON lab_report_acknowledgements FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m11_repack_insert ON lab_report_acknowledgements FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND acknowledged_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON lab_report_acknowledgements TO medicuria_clinical_runtime;
COMMIT;
