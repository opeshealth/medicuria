-- MEDICURIA V1159 - M10: a task reopened at reception is To do again, as drawn (4-reception.html, Tasks: Start, Done, Reopen).
--
-- The receptionist works on department tasks through the narrow permission nursing_task:desk_perform (NursingTaskJdbc.requireDeskTask):
-- never a patient's, critical or independently verified task. A permission is not visible to the database, so that rule is enforced in Java.
-- What the database had to learn is one more allowed change: the V1147 reopen (PERFORMED to ASSIGNED, same assignee, outcome cleared) may also
-- clear the acceptance, so that the task shows Start again. The guard below is the V1147 guard with exactly that exception. A reopen that keeps
-- the acceptance (nursing) is still accepted, and outside a reopen the acceptance is still recorded once per assignment. The ACCEPTED event
-- stays on the append-only nursing_task_events ledger.
-- No new table, column, grant or policy: R496 already lets the runtime role write accepted_by and accepted_at, so there is no R1159.
BEGIN;

CREATE OR REPLACE FUNCTION nursing_tasks_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE reopen boolean;
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'nursing tasks are never deleted' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.task_id,NEW.command_id,NEW.patient_id,NEW.encounter_id,NEW.care_plan_id,NEW.category_system,NEW.category_code,NEW.category_display,NEW.description,NEW.priority,NEW.due_at,NEW.policy_id,NEW.policy_version,NEW.grace_seconds,NEW.is_critical,NEW.requires_verification,NEW.escalate_after_seconds,NEW.authorization_ref,NEW.created_by,NEW.created_at,NEW.ward_id,NEW.instructions)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.task_id,OLD.command_id,OLD.patient_id,OLD.encounter_id,OLD.care_plan_id,OLD.category_system,OLD.category_code,OLD.category_display,OLD.description,OLD.priority,OLD.due_at,OLD.policy_id,OLD.policy_version,OLD.grace_seconds,OLD.is_critical,OLD.requires_verification,OLD.escalate_after_seconds,OLD.authorization_ref,OLD.created_by,OLD.created_at,OLD.ward_id,OLD.instructions) THEN
  RAISE EXCEPTION 'task definition is immutable' USING ERRCODE = '23514';
 END IF;
 -- V1147: the only way back from PERFORMED: to ASSIGNED, same assignee, outcome fully cleared
 reopen := OLD.status = 'PERFORMED' AND NEW.status = 'ASSIGNED'
           AND NEW.assigned_to IS NOT DISTINCT FROM OLD.assigned_to
           AND NEW.outcome_by IS NULL AND NEW.outcome_at IS NULL AND NEW.outcome_shift_id IS NULL AND NEW.outcome_note IS NULL;
 IF OLD.status IN ('REVIEWED','NOT_DONE','CANCELLED') OR (OLD.status = 'PERFORMED' AND NEW.status <> 'REVIEWED' AND NOT reopen) THEN
  RAISE EXCEPTION 'a finished task is final' USING ERRCODE = '23514';
 END IF;
 IF NEW.version <> OLD.version + 1 THEN RAISE EXCEPTION 'optimistic version must advance by one' USING ERRCODE = '23514'; END IF;
 IF NOT ((OLD.status = 'PLANNED' AND NEW.status IN ('PLANNED','ASSIGNED','CANCELLED'))
      OR (OLD.status = 'ASSIGNED' AND NEW.status IN ('ASSIGNED','PERFORMED','NOT_DONE','CANCELLED'))
      OR (OLD.status = 'PERFORMED' AND NEW.status = 'REVIEWED')
      OR reopen) THEN
  RAISE EXCEPTION 'invalid task transition % -> %', OLD.status, NEW.status USING ERRCODE = '23514';
 END IF;
 IF OLD.escalated_at IS NOT NULL AND NEW.escalated_at IS DISTINCT FROM OLD.escalated_at THEN
  RAISE EXCEPTION 'escalation is set once' USING ERRCODE = '23514';
 END IF;
 IF OLD.status = 'PERFORMED' AND NOT reopen AND ROW(NEW.assigned_to,NEW.outcome_by,NEW.outcome_at,NEW.outcome_note) IS DISTINCT FROM ROW(OLD.assigned_to,OLD.outcome_by,OLD.outcome_at,OLD.outcome_note) THEN
  RAISE EXCEPTION 'the recorded outcome is final' USING ERRCODE = '23514';
 END IF;
 IF NEW.assigned_to IS NOT DISTINCT FROM OLD.assigned_to AND OLD.accepted_by IS NOT NULL AND ROW(NEW.accepted_by,NEW.accepted_at) IS DISTINCT FROM ROW(OLD.accepted_by,OLD.accepted_at)
    -- V1159: a reopen may clear the acceptance together with the outcome
    AND NOT (reopen AND NEW.accepted_by IS NULL AND NEW.accepted_at IS NULL) THEN
  RAISE EXCEPTION 'acceptance is recorded once per assignment' USING ERRCODE = '23514';
 END IF;
 IF NEW.accepted_by IS NOT NULL AND OLD.accepted_by IS NULL AND NEW.status <> 'ASSIGNED' THEN
  RAISE EXCEPTION 'only an assigned task can be accepted' USING ERRCODE = '23514';
 END IF;
 IF NEW.handover_id IS DISTINCT FROM OLD.handover_id AND (NEW.handover_id IS NULL OR NEW.status <> 'ASSIGNED' OR NEW.assigned_to IS NOT DISTINCT FROM OLD.assigned_to) THEN
  RAISE EXCEPTION 'a handover reference is recorded only when the handover moves the task to another nurse' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;

-- Reception's open tasks nobody has started (GET /api/v1/clinical/nursing/desk-tasks), earliest due first.
CREATE INDEX nursing_tasks_desk_idx ON nursing_tasks(tenant_id, facility_id, ward_id, category_code, due_at, task_id)
 WHERE status = 'PLANNED' AND patient_id IS NULL;

COMMIT;
