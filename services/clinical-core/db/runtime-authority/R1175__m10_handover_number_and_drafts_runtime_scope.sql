-- MEDICURIA R1175 (runtime-authority overlay) - M10 handover sends and drafts (V1175): scoped policies and least-privilege grants for
-- medicuria_clinical_runtime. GATED BUILD (Issue #71): apply AFTER V1175 and R083/R084. No hospital approval implied.
-- A draft is private: every draft policy also binds the row to the signed-in author.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1175';
 END IF;
END $guard$;
CREATE POLICY m10_ho_send_select ON nursing_handover_sends FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_ho_send_insert ON nursing_handover_sends FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND sender_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON nursing_handover_sends TO medicuria_clinical_runtime;
CREATE POLICY m10_ho_draft_select ON nursing_handover_drafts FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND author_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m10_ho_draft_insert ON nursing_handover_drafts FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND author_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m10_ho_draft_update ON nursing_handover_drafts FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND author_id=NULLIF(current_setting('app.actor_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND author_id=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON nursing_handover_drafts TO medicuria_clinical_runtime;
GRANT UPDATE (revision,content,content_digest,last_command_id,authorization_ref,saved_at) ON nursing_handover_drafts TO medicuria_clinical_runtime;
CREATE POLICY m10_ho_draft_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='nursing_handover_draft' AND event_type IN ('nursing_handover_draft.saved','nursing_handover_draft.cleared')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
