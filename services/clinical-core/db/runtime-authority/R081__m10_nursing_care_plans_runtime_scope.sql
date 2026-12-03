-- MEDICURIA R081 (runtime-authority overlay) - M10 nursing care plans: scoped policies and least-privilege grants for medicuria_clinical_runtime.
-- GATED BUILD (Issue #71): apply AFTER V001-V083. Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R081';
 END IF;
END $guard$;
CREATE POLICY m10_plan_select ON nursing_care_plans FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_rev_select ON nursing_care_plan_revisions FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_plan_insert ON nursing_care_plans FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='DRAFT' AND created_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
-- UPDATE policies are scope-only on purpose: finality is enforced by the guard triggers, and FOR UPDATE row locks must still see finished rows so
-- that replays and stable refusals (plan_state, task_state, already_decided) work instead of a misleading not_found.
CREATE POLICY m10_plan_update ON nursing_care_plans FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND (closed_by IS NULL OR closed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid));
CREATE POLICY m10_rev_insert ON nursing_care_plan_revisions FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='PROPOSED' AND proposed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m10_rev_update ON nursing_care_plan_revisions FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND (decided_by IS NULL OR status='SUPERSEDED' OR decided_by=NULLIF(current_setting('app.actor_id',true),'')::uuid));
GRANT SELECT,INSERT ON nursing_care_plans, nursing_care_plan_revisions TO medicuria_clinical_runtime;
GRANT UPDATE (status,latest_revision,approved_revision,version,closed_by,closed_at,close_reason_code,close_command_id) ON nursing_care_plans TO medicuria_clinical_runtime;
GRANT UPDATE (status,decided_by,decided_at,decision_reason_code,decision_command_id,decision_authorization_ref,superseded_at) ON nursing_care_plan_revisions TO medicuria_clinical_runtime;
CREATE POLICY m10_plan_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='nursing_care_plan' AND event_type IN ('nursing_care_plan.drafted','nursing_care_plan.draft_revised','nursing_care_plan.published','nursing_care_plan.revision_proposed','nursing_care_plan.revision_approved','nursing_care_plan.revision_rejected','nursing_care_plan.completed','nursing_care_plan.cancelled')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
