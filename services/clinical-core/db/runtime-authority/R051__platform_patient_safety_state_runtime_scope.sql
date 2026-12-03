-- MEDICURIA R051 (runtime-authority overlay) - PLATFORM patient_safety_state: scoped policies and least-privilege grants for medicuria_clinical_runtime. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
-- Apply AFTER V001-V053. Source-integration only; no hospital approval implied.
-- Scope contract (facility.ScopedDbTransaction): transaction-local app.tenant_id / app.facility_id / app.actor_id, set by the server from a verified identity.
-- The safety row can be UPDATED (inserted only through R053; never deleted) and only column-wise; the V051 triggers force +1 revisions that carry a revision-log row.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R051';
 END IF;
END $guard$;

CREATE POLICY m00_safety_select ON patient_safety_state FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m00_safety_update ON patient_safety_state FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
GRANT SELECT ON patient_safety_state TO medicuria_clinical_runtime;
GRANT UPDATE (safety_revision,updated_at,last_writer_module,last_writer_command_id) ON patient_safety_state TO medicuria_clinical_runtime;

CREATE POLICY m00_revlog_select ON safety_revision_log FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m00_revlog_insert ON safety_revision_log FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON safety_revision_log TO medicuria_clinical_runtime;

CREATE POLICY m00_inputstate_select ON safety_input_state FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m00_inputstate_insert ON safety_input_state FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m00_inputstate_update ON safety_input_state FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
GRANT SELECT,INSERT ON safety_input_state TO medicuria_clinical_runtime;
GRANT UPDATE (entity_type,entity_id,entity_version,state,source,recorded_at,effective_at,registry_version,safety_revision,writer_module) ON safety_input_state TO medicuria_clinical_runtime;

-- Append-only, hash-chained audit: SELECT and INSERT only.
CREATE POLICY m00_audit_select ON safety_command_audit FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m00_audit_insert ON safety_command_audit FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND actor_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON safety_command_audit TO medicuria_clinical_runtime;

-- Governed configuration is tenant-wide. The maker proposes a DRAFT as itself; activation records the checker as the acting identity (V051 also forbids checker = maker).
CREATE POLICY m00_config_select ON safety_governed_config FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid);
CREATE POLICY m00_config_insert ON safety_governed_config FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND status='DRAFT' AND proposed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m00_config_update ON safety_governed_config FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid
  AND (status<>'ACTIVE' OR approved_by=NULLIF(current_setting('app.actor_id',true),'')::uuid)
  AND (status<>'DRAFT' OR proposed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid));
GRANT SELECT,INSERT ON safety_governed_config TO medicuria_clinical_runtime;
GRANT UPDATE (payload,evidence_ref,authorization_ref,status,approved_by,approved_at,retired_at) ON safety_governed_config TO medicuria_clinical_runtime;

-- Transactional outbox: exactly the platform revision event, in scope, undelivered.
CREATE POLICY m00_safety_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='patient_safety' AND event_type='patient_safety.revision_advanced' AND aggregate_revision>=2
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
