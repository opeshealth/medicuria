-- MEDICURIA V497 - M10 shift handover carry-over, GATED BUILD (Issue #71). Additive, authority-free (R497 holds grants/policies).
-- Extends the V083 SBAR handover (never replaces it):
--  * due_dose_ids: the medication doses (M08 dose ids of the same patient) the sending nurse names as due, so the receiving nurse sees them
--    with the SBAR. Only identifiers are stored; the dose itself stays owned by M08/M09 and is read from there.
--  * transferred_task_ids: set once, at acknowledgement, to the open tasks that moved from the sender to the receiving nurse.
-- The SBAR content, the outstanding task list and the due dose list stay immutable after submission.

ALTER TABLE nursing_handovers ADD COLUMN due_dose_ids jsonb NOT NULL DEFAULT '[]'::jsonb
 CHECK (jsonb_typeof(due_dose_ids) = 'array' AND jsonb_array_length(due_dose_ids) <= 50);
ALTER TABLE nursing_handovers ADD COLUMN transferred_task_ids jsonb
 CHECK (transferred_task_ids IS NULL OR (jsonb_typeof(transferred_task_ids) = 'array' AND jsonb_array_length(transferred_task_ids) <= 50));
ALTER TABLE nursing_handovers ADD CONSTRAINT nursing_handovers_transfer_on_ack CHECK (transferred_task_ids IS NULL OR status = 'ACKNOWLEDGED');

CREATE OR REPLACE FUNCTION nursing_handovers_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'handovers are never deleted' USING ERRCODE = '23514'; END IF;
 IF OLD.status <> 'SUBMITTED' THEN RAISE EXCEPTION 'a decided handover is final' USING ERRCODE = '23514'; END IF;
 IF NEW.status = 'SUBMITTED' OR
    ROW(NEW.tenant_id,NEW.facility_id,NEW.handover_id,NEW.command_id,NEW.patient_id,NEW.encounter_id,NEW.sender_id,NEW.receiver_id,NEW.sender_shift_id,NEW.situation,NEW.background,NEW.assessment,NEW.recommendation,NEW.outstanding_task_ids,NEW.authorization_ref,NEW.submitted_at,NEW.due_dose_ids)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.handover_id,OLD.command_id,OLD.patient_id,OLD.encounter_id,OLD.sender_id,OLD.receiver_id,OLD.sender_shift_id,OLD.situation,OLD.background,OLD.assessment,OLD.recommendation,OLD.outstanding_task_ids,OLD.authorization_ref,OLD.submitted_at,OLD.due_dose_ids) THEN
  RAISE EXCEPTION 'handover content is immutable; only the single decision may be recorded' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
