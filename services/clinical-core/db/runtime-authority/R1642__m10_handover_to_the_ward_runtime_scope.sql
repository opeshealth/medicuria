-- MEDICURIA R1642 (runtime-authority overlay) - M10 handover to the next shift of the ward (V1642): the runtime role may read the minutes in force,
-- may write and read the note that the head nurse was told, and may write the outbox event nursing_handover.late (handover id and the people told,
-- no patient and no clinical text), which NursingTaskReminderRelay hands to the M37 inbox. The other handover events keep their policy (R083).
-- Apply AFTER V1642 and before the service. Safe to apply again.
BEGIN;
DO $guard$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1642';
 END IF;
END $guard$;
GRANT EXECUTE ON FUNCTION nursing_ward_handover_minutes(uuid, uuid) TO medicuria_clinical_runtime;
DROP POLICY IF EXISTS m10_ho_late_select ON nursing_handover_late_flags;
CREATE POLICY m10_ho_late_select ON nursing_handover_late_flags FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
DROP POLICY IF EXISTS m10_ho_late_insert ON nursing_handover_late_flags;
CREATE POLICY m10_ho_late_insert ON nursing_handover_late_flags FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
GRANT SELECT,INSERT ON nursing_handover_late_flags TO medicuria_clinical_runtime;
DROP POLICY IF EXISTS m10_ho_late_outbox_insert ON clinical_outbox;
CREATE POLICY m10_ho_late_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='nursing_handover' AND event_type='nursing_handover.late' AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
