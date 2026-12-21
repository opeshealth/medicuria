-- MEDICURIA R1168 (runtime-authority overlay) - M11 laboratory notices: the messages the laboratory leaves for the next person.
-- One outbox aggregate (lab_notice), identifiers and codes only, relayed to M37 by LabNotificationRelay: request returned to the doctor, sample
-- rejected, outside laboratory result attached, analyser fault. No table, column or grant is added, so there is no V1168. Apply AFTER R1167.
-- Apply before the service version that writes these events: without this policy the return, reject, review and fault commands are refused.
-- Rollback: DROP POLICY m11_notice_outbox_insert ON clinical_outbox;
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1168';
 END IF;
END $guard$;
CREATE POLICY m11_notice_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='lab_notice' AND event_type IN ('lab.notice.order_returned','lab.notice.specimen_rejected','lab.notice.outside_result','lab.notice.analyser_fault')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
