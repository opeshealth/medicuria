-- MEDICURIA R611 (runtime-authority overlay) - M10 handover questions (V611): scoped policies and least-privilege grants for medicuria_clinical_runtime.
-- GATED BUILD (Issue #71): apply AFTER V001-V611 and R083/R084. Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R611';
 END IF;
END $guard$;
CREATE POLICY m10_ho_q_select ON nursing_handover_questions FOR SELECT TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_ho_q_insert ON nursing_handover_questions FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND answer IS NULL AND asked_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m10_ho_q_answer ON nursing_handover_questions FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid) WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND answered_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON nursing_handover_questions TO medicuria_clinical_runtime;
GRANT UPDATE (answer,answer_command_id,answered_by,answered_at,answer_authorization_ref) ON nursing_handover_questions TO medicuria_clinical_runtime;
CREATE POLICY m10_ho_q_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='nursing_handover_question' AND event_type IN ('nursing_handover_question.asked','nursing_handover_question.answered')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
