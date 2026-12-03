-- MEDICURIA R140 (runtime-authority overlay) - M01 reviewed unmerge. Apply after V140, only where the restricted runtime role exists.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R140';
 END IF;
END $guard$;
CREATE POLICY m01_unmerge_select ON patient_unmerge_requests FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m01_unmerge_insert ON patient_unmerge_requests FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status='PENDING' AND requested_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m01_unmerge_decide ON patient_unmerge_requests FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='PENDING')
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status IN ('APPROVED','REJECTED') AND decided_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m01_unmerge_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='patient' AND event_type IN ('patient.unmerge.requested','patient.unmerged','patient.unmerge.rejected')
  AND delivered_at IS NULL AND delivery_attempts=0);
GRANT SELECT,INSERT ON patient_unmerge_requests TO medicuria_clinical_runtime;
GRANT UPDATE (status,decided_by,decided_at,decision_reason) ON patient_unmerge_requests TO medicuria_clinical_runtime;
COMMIT;
