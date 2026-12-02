-- MEDICURIA R050 (runtime-authority overlay) - M06 observation policy and quarantine: scoped policies and least-privilege grants for medicuria_clinical_runtime.
-- Apply AFTER V001-V050. Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R050';
 END IF;
END $guard$;
-- policy versions: read in scope; propose only as PROPOSED by the acting user; review (activate / reject) and retire as separate transitions
CREATE POLICY m06_pol_select ON observation_policy_versions FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m06_pol_insert ON observation_policy_versions FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status='PROPOSED' AND proposed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m06_pol_review ON observation_policy_versions FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='PROPOSED')
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status IN ('ACTIVE','REJECTED') AND reviewed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m06_pol_retire ON observation_policy_versions FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='ACTIVE')
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status='RETIRED' AND retired_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON observation_policy_versions TO medicuria_clinical_runtime;
GRANT UPDATE (status,reviewed_by,reviewed_at,review_note,retired_by,retired_at) ON observation_policy_versions TO medicuria_clinical_runtime;
-- quarantine
CREATE POLICY m06_quar_select ON observation_quarantine FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m06_quar_insert ON observation_quarantine FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status='QUARANTINED' AND quarantined_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m06_quar_resolve ON observation_quarantine FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='QUARANTINED')
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status IN ('RELEASED','DISCARDED') AND resolved_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON observation_quarantine TO medicuria_clinical_runtime;
GRANT UPDATE (status,resolved_by,resolved_at,resolution_code) ON observation_quarantine TO medicuria_clinical_runtime;
-- outbox: governance events only
CREATE POLICY m06_gov_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND ((aggregate_type='observation_policy' AND event_type IN ('observation_policy.proposed','observation_policy.activated','observation_policy.rejected','observation_policy.retired'))
    OR (aggregate_type='observation_quarantine' AND event_type IN ('observation.quarantined','observation.quarantine_released','observation.quarantine_discarded')))
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
