-- MEDICURIA R1244 (runtime-authority overlay) - the list of undelivered hand-offs and "Send again" (V1244) for medicuria_clinical_runtime. Apply AFTER V1244 and R152.
-- The runtime reads how the hand-offs of its own facility stand: which event, since when, why it failed. Never the content (payload) of an event.
-- It may take the "given up" mark off an undelivered event, and nothing else: delivery itself stays with medicuria_outbox_dispatcher.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1244';
 END IF;
END $guard$;
DROP POLICY IF EXISTS outbox_hand_offs_select ON clinical_outbox;
CREATE POLICY outbox_hand_offs_select ON clinical_outbox FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
DROP POLICY IF EXISTS outbox_hand_offs_send_again ON clinical_outbox;
CREATE POLICY outbox_hand_offs_send_again ON clinical_outbox FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND dead_lettered_at IS NOT NULL)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND dead_lettered_at IS NULL AND delivered_at IS NULL);
GRANT SELECT (tenant_id,facility_id,event_id,event_type,aggregate_type,aggregate_id,aggregate_revision,created_at,delivered_at,delivery_attempts,next_attempt_at,last_error_class,dead_lettered_at)
 ON clinical_outbox TO medicuria_clinical_runtime;
GRANT UPDATE (dead_lettered_at,next_attempt_at) ON clinical_outbox TO medicuria_clinical_runtime;
DROP POLICY IF EXISTS outbox_resends_select ON clinical_outbox_resends;
CREATE POLICY outbox_resends_select ON clinical_outbox_resends FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
DROP POLICY IF EXISTS outbox_resends_insert ON clinical_outbox_resends;
CREATE POLICY outbox_resends_insert ON clinical_outbox_resends FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND requested_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON clinical_outbox_resends TO medicuria_clinical_runtime;
COMMIT;
