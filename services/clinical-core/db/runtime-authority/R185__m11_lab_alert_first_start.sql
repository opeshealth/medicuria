-- MEDICURIA R185 (runtime-authority overlay) - the outbox dispatcher records the first start and its suppressions; staff of the facility may read them.
-- The dispatcher still reads no clinical table and cannot change or remove a trace.
BEGIN;
GRANT SELECT, INSERT ON lab_alert_relay_starts, lab_alert_suppressions TO medicuria_outbox_dispatcher;
CREATE POLICY lab_alert_start_dispatcher_read ON lab_alert_relay_starts FOR SELECT TO medicuria_outbox_dispatcher USING (true);
CREATE POLICY lab_alert_start_dispatcher_write ON lab_alert_relay_starts FOR INSERT TO medicuria_outbox_dispatcher WITH CHECK (true);
CREATE POLICY lab_alert_suppression_dispatcher_read ON lab_alert_suppressions FOR SELECT TO medicuria_outbox_dispatcher USING (true);
CREATE POLICY lab_alert_suppression_dispatcher_write ON lab_alert_suppressions FOR INSERT TO medicuria_outbox_dispatcher WITH CHECK (true);
GRANT SELECT ON lab_alert_relay_starts, lab_alert_suppressions TO medicuria_clinical_runtime;
CREATE POLICY lab_alert_start_scope ON lab_alert_relay_starts FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY lab_alert_suppression_scope ON lab_alert_suppressions FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
COMMIT;
