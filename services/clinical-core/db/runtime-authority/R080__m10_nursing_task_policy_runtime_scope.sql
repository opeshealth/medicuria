-- MEDICURIA R080 (runtime-authority overlay) - M10 nursing task policies: scoped policies and least-privilege grants for medicuria_clinical_runtime.
-- GATED BUILD (Issue #71): apply AFTER V001-V083. Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R080';
 END IF;
END $guard$;
CREATE POLICY m10_pol_select ON nursing_task_policies FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_pol_insert ON nursing_task_policies FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='PROPOSED' AND proposed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m10_pol_review ON nursing_task_policies FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='PROPOSED')
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status IN ('ACTIVE','REJECTED') AND reviewed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m10_pol_retire ON nursing_task_policies FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='ACTIVE')
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='RETIRED' AND retired_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON nursing_task_policies TO medicuria_clinical_runtime;
GRANT UPDATE (status,reviewed_by,reviewed_at,review_note,retired_by,retired_at) ON nursing_task_policies TO medicuria_clinical_runtime;
CREATE POLICY m10_pol_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='nursing_policy' AND event_type IN ('nursing_policy.proposed','nursing_policy.activated','nursing_policy.rejected','nursing_policy.retired')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
