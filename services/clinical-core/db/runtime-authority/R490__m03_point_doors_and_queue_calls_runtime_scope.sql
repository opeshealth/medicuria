-- MEDICURIA R490 (runtime-authority overlay) - consultation point doors and the queue call record for medicuria_clinical_runtime.
-- Apply AFTER V490 (and V421/R421, R006). Own tenant and facility only; every call names the bound actor and is insert-only (V490 refuses changes).
-- The outbox grant is this aggregate and event only: the references-only event that the queue-call relay hands to M37 as a patient message
-- (SMS or push). M37 applies consent, channel settings, contact resolution and templates, and refuses when any is missing.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R490';
 END IF;
END $guard$;
CREATE POLICY consultation_queue_calls_select ON consultation_queue_calls FOR SELECT TO medicuria_clinical_runtime USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY consultation_queue_calls_insert ON consultation_queue_calls FOR INSERT TO medicuria_clinical_runtime WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND called_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY consultation_call_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='consultation_call' AND event_type='consultation.queue.called' AND delivered_at IS NULL AND delivery_attempts=0);
GRANT SELECT,INSERT ON consultation_queue_calls TO medicuria_clinical_runtime;
GRANT UPDATE (door_label) ON consultation_points TO medicuria_clinical_runtime;
GRANT INSERT ON clinical_outbox TO medicuria_clinical_runtime;
COMMIT;
