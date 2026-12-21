-- MEDICURIA R1177 (runtime-authority overlay) - doctor report settings and the author of a note (V1177). Apply after V1177, only where the
-- restricted runtime role exists. Same shape as R1153: own tenant and facility; a new version is written as its author; the change writes one
-- undelivered outbox event of this one type (aggregate = the facility). note_signature_worklist_index keeps its R218 policies: the author is
-- filled on a row of the open patient and encounter only. The document number is given by the V1177 trigger and never updated.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1177';
 END IF;
END $guard$;
DROP POLICY IF EXISTS nursing_doctor_report_settings_select ON nursing_doctor_report_settings;
DROP POLICY IF EXISTS nursing_doctor_report_settings_insert ON nursing_doctor_report_settings;
DROP POLICY IF EXISTS m10_doctor_report_settings_outbox_insert ON clinical_outbox;
CREATE POLICY nursing_doctor_report_settings_select ON nursing_doctor_report_settings FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY nursing_doctor_report_settings_insert ON nursing_doctor_report_settings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND changed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m10_doctor_report_settings_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='nursing_doctor_report_settings' AND aggregate_id=facility_id AND event_type='nursing.doctor_report_settings_changed'
  AND delivered_at IS NULL AND delivery_attempts=0);
GRANT SELECT,INSERT ON nursing_doctor_report_settings TO medicuria_clinical_runtime;
GRANT UPDATE (author_id) ON note_signature_worklist_index TO medicuria_clinical_runtime;
COMMIT;
