-- MEDICURIA R036 (runtime-authority overlay) - M03 acuity policy: scoped policies and least-privilege grants for medicuria_clinical_runtime.
-- Apply AFTER V001-V035. Source-integration only; no hospital or clinical approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R036';
 END IF;
END $guard$;
CREATE POLICY m03_acuity_select ON triage_acuity_policy_versions FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m03_acuity_insert ON triage_acuity_policy_versions FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status='PROPOSED' AND proposed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m03_acuity_review ON triage_acuity_policy_versions FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='PROPOSED')
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status IN ('ACTIVE','REJECTED') AND reviewed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m03_acuity_retire ON triage_acuity_policy_versions FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='ACTIVE')
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status='RETIRED' AND retired_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON triage_acuity_policy_versions TO medicuria_clinical_runtime;
GRANT UPDATE (status,reviewed_by,reviewed_at,review_note,retired_by,retired_at) ON triage_acuity_policy_versions TO medicuria_clinical_runtime;
CREATE POLICY m03_acuity_label_select ON triage_acuity_labels FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m03_acuity_label_insert ON triage_acuity_labels FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
GRANT SELECT,INSERT ON triage_acuity_labels TO medicuria_clinical_runtime;
CREATE POLICY m03_acuity_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='triage_acuity_policy' AND event_type IN ('triage_acuity_policy.proposed','triage_acuity_policy.activated','triage_acuity_policy.rejected')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
