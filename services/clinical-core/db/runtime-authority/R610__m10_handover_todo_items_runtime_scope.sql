-- MEDICURIA R610 (runtime-authority overlay) - M10 handover to-do items (V610): scoped policies and least-privilege grants for medicuria_clinical_runtime.
-- GATED BUILD (Issue #71): apply AFTER V001-V610 and R083/R084. Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R610';
 END IF;
END $guard$;
CREATE POLICY m10_ho_todo_select ON nursing_handover_todo_items FOR SELECT TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m10_ho_todo_insert ON nursing_handover_todo_items FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND done=false AND added_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m10_ho_todo_tick ON nursing_handover_todo_items FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid) WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND done_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON nursing_handover_todo_items TO medicuria_clinical_runtime;
GRANT UPDATE (done,done_command_id,done_by,done_at,done_authorization_ref) ON nursing_handover_todo_items TO medicuria_clinical_runtime;
CREATE POLICY m10_ho_todo_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='nursing_handover_todo' AND event_type IN ('nursing_handover_todo.added','nursing_handover_todo.done')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
