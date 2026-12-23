-- Runtime scope of V1237 for medicuria_clinical_runtime. Apply AFTER V1237, R488 (consultation_held_requests) and R1157 (consultation_arrival_settings).
-- The mark of a request that ran out is one more column the release may write; row access stays the R488 policies. The options column is covered by
-- the R1157 table grants.
BEGIN;
GRANT UPDATE (expired_at) ON consultation_held_requests TO medicuria_clinical_runtime;
GRANT EXECUTE ON FUNCTION patient_open_work(uuid) TO medicuria_clinical_runtime;
-- Two more messages of the triage relay (identifiers only): a signed reading beyond the hospital's critical limit, and an emergency arrival.
CREATE POLICY m03_triage_message_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='triage_escalation' AND event_type IN ('triage.critical.signed','triage.emergency.arrived')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
