-- MEDICURIA R1692 (runtime-authority overlay) - M12, handovers of imaging reports (V1692): the runtime role reads and adds rows of its own facility in the
-- name of the person who acts, never changes one, and may call the two functions that name the version in force and the version the patient holds.
-- Apply straight after V1692 and before the service: without it the lists of the imaging department fail. Safe to apply again.
BEGIN;
DO $guard$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1692';
 END IF;
END $guard$;
DROP POLICY IF EXISTS m12_report_handover_select ON imaging_report_handovers;
CREATE POLICY m12_report_handover_select ON imaging_report_handovers FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
DROP POLICY IF EXISTS m12_report_handover_insert ON imaging_report_handovers;
CREATE POLICY m12_report_handover_insert ON imaging_report_handovers FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND handed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON imaging_report_handovers TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION imaging_current_report_version(uuid,uuid,uuid), imaging_patient_report_version(uuid,uuid,uuid) TO medicuria_clinical_runtime;
COMMIT;
