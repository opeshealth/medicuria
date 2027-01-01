-- Undo of V1642, only with the earlier clinical service running. The earlier service works on the V1642 schema as it is, so this file is needed only
-- to take the schema back as well. A handover is a record of care and is never deleted: while one given to a ward exists, the schema stays and this
-- file stops with a message. The rights of R1642 on the dropped table, function and outbox event go with them or are dropped here.
BEGIN;
SET LOCAL lock_timeout='10s';
DO $kept$ BEGIN
 IF EXISTS (SELECT 1 FROM nursing_handovers WHERE receiver_ward_id IS NOT NULL) OR EXISTS (SELECT 1 FROM nursing_handover_sends WHERE receiver_ward_id IS NOT NULL) THEN
  RAISE EXCEPTION 'U1642: handovers given to a ward exist and are kept. Leave the V1642 schema in place: the earlier service runs on it.';
 END IF;
END $kept$;
DROP POLICY IF EXISTS m10_ho_late_outbox_insert ON clinical_outbox;
DROP TABLE IF EXISTS nursing_handover_late_flags;
DROP FUNCTION IF EXISTS nursing_handover_late_flags_guard();
DROP TRIGGER IF EXISTS a_handover_accept_due_stamp ON nursing_handovers;
DROP FUNCTION IF EXISTS nursing_handover_accept_due_stamp();
-- The guard of V1175 again.
CREATE OR REPLACE FUNCTION nursing_handovers_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'handovers are never deleted' USING ERRCODE = '23514'; END IF;
 IF OLD.status <> 'SUBMITTED' THEN RAISE EXCEPTION 'a decided handover is final' USING ERRCODE = '23514'; END IF;
 IF NEW.status = 'SUBMITTED' OR
    ROW(NEW.tenant_id,NEW.facility_id,NEW.handover_id,NEW.command_id,NEW.patient_id,NEW.encounter_id,NEW.sender_id,NEW.receiver_id,NEW.sender_shift_id,NEW.situation,NEW.background,NEW.assessment,NEW.recommendation,NEW.outstanding_task_ids,NEW.authorization_ref,NEW.submitted_at,NEW.due_dose_ids,NEW.ward_batch_id,NEW.ward_id,NEW.stability,NEW.todos,NEW.waiting_for,NEW.send_id)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.handover_id,OLD.command_id,OLD.patient_id,OLD.encounter_id,OLD.sender_id,OLD.receiver_id,OLD.sender_shift_id,OLD.situation,OLD.background,OLD.assessment,OLD.recommendation,OLD.outstanding_task_ids,OLD.authorization_ref,OLD.submitted_at,OLD.due_dose_ids,OLD.ward_batch_id,OLD.ward_id,OLD.stability,OLD.todos,OLD.waiting_for,OLD.send_id) THEN
  RAISE EXCEPTION 'handover content is immutable; only the single decision may be recorded' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
DROP INDEX IF EXISTS nursing_handovers_ward_waiting_idx;
ALTER TABLE nursing_handovers
 DROP CONSTRAINT IF EXISTS nursing_handovers_send_any_receiver_fk, DROP CONSTRAINT IF EXISTS nursing_handovers_accept_due,
 DROP CONSTRAINT IF EXISTS nursing_handovers_ward_never_refused, DROP CONSTRAINT IF EXISTS nursing_handovers_accepted_by_another,
 DROP CONSTRAINT IF EXISTS nursing_handovers_one_receiver, DROP COLUMN IF EXISTS accept_due_at, DROP COLUMN IF EXISTS receiver_ward_id,
 ALTER COLUMN receiver_id SET NOT NULL;
ALTER TABLE nursing_handover_sends DROP CONSTRAINT IF EXISTS nursing_handover_sends_one_receiver, DROP COLUMN IF EXISTS receiver_ward_id,
 ALTER COLUMN receiver_id SET NOT NULL;
DROP FUNCTION IF EXISTS nursing_ward_handover_minutes(uuid, uuid);
ALTER TABLE nursing_handover_settings DROP COLUMN IF EXISTS ward_unaccepted_minutes;
COMMIT;
