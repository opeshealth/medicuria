-- MEDICURIA R045 (runtime-authority overlay) - M05 attachment references. Apply AFTER V001-V046. Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R045';
 END IF;
END $guard$;
CREATE POLICY m05_att_select ON note_attachment_refs FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m05_att_insert ON note_attachment_refs FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND scan_status='PENDING' AND registered_by=NULLIF(current_setting('app.actor_id',true),'')::uuid AND consent_withdrawn_at IS NULL);
-- Actor binding of scan results and withdrawals is enforced by the V045 guard trigger (it can compare OLD and NEW).
CREATE POLICY m05_att_update ON note_attachment_refs FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m05_att_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='note_attachment' AND event_type IN ('attachment.registered','attachment.scanned','attachment.consent_withdrawn')
  AND delivered_at IS NULL AND delivery_attempts=0);
GRANT SELECT,INSERT ON note_attachment_refs TO medicuria_clinical_runtime;
GRANT UPDATE (scan_status,scan_engine,scan_report_sha256,scanned_by,scanned_at,consent_withdrawn_by,consent_withdrawn_at) ON note_attachment_refs TO medicuria_clinical_runtime;
COMMIT;
