-- MEDICURIA R1179 (runtime-authority overlay) - M11 analyser messages without a known sample (V1179): scoped policies and least-privilege grants.
-- Apply AFTER V1179. lab_results has table-wide INSERT (R092), so machine_note needs no grant.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1179';
 END IF;
END $guard$;
CREATE POLICY m11_analyser_message_select ON lab_analyser_messages FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m11_analyser_message_insert ON lab_analyser_messages FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND received_by=NULLIF(current_setting('app.actor_id',true),'')::uuid AND status='WAITING');
CREATE POLICY m11_analyser_message_update ON lab_analyser_messages FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='WAITING')
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status IN ('MATCHED','REJECTED') AND decided_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON lab_analyser_messages TO medicuria_clinical_runtime;
GRANT UPDATE (status,decided_by,decided_at,checked_how,reject_reason_code,result_id) ON lab_analyser_messages TO medicuria_clinical_runtime;
CREATE POLICY m11_analyser_message_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='lab_analyser_message' AND event_type IN ('lab.analyser_message.received','lab.analyser_message.matched','lab.analyser_message.rejected')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
