-- V1147: (1) reopen a PERFORMED nursing task, (2) incident category PRIVACY_BREACH (Reception drawing "Privacy").
--
-- (1) POST /api/v1/clinical/nursing/tasks/{taskId}/reopen moves a PERFORMED task back to ASSIGNED (same nurse) with a
--     required reason. The recorded outcome on the task row is cleared, but nothing is lost: the PERFORMED event stays on the
--     append-only nursing_task_events ledger and a REOPENED event (reason in note, required) is added in the same transaction.
--     The guard below is the V496 guard with exactly one extra transition, PERFORMED -> ASSIGNED, allowed only when the
--     outcome columns are cleared and the assignee is unchanged. A REVIEWED (verified) task can never be reopened.
-- (2) The incident_reports category check gains PRIVACY_BREACH; existing rows are untouched (the set only grows).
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
 IF NEW.assigned_to IS NOT DISTINCT FROM OLD.assigned_to AND OLD.accepted_by IS NOT NULL AND ROW(NEW.accepted_by,NEW.accepted_at) IS DISTINCT FROM ROW(OLD.accepted_by,OLD.accepted_at) THEN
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

-- ledger: REOPENED joins the event types and always carries its reason
ALTER TABLE nursing_task_events DROP CONSTRAINT IF EXISTS nursing_task_events_type_check;
ALTER TABLE nursing_task_events ADD CONSTRAINT nursing_task_events_type_check
 CHECK (event_type IN ('CREATED','ASSIGNED','REASSIGNED','ACCEPTED','PERFORMED','NOT_DONE','VERIFIED','CANCELLED','ESCALATED','HANDED_OVER',
                       'COMMENT','REPEAT_STOPPED','ROUND_SKIPPED','REMINDED','REOPENED'));
ALTER TABLE nursing_task_events ADD CONSTRAINT nursing_task_events_reopen_reason_check
 CHECK (event_type <> 'REOPENED' OR (note IS NOT NULL AND length(btrim(note)) BETWEEN 1 AND 500));

-- incidents: replace the V514 inline category check (whatever its generated name) with a named one that adds PRIVACY_BREACH
DO $drop$
DECLARE c text;
BEGIN
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = 'incident_reports'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%MEDICATION_ERROR%' LOOP
  EXECUTE format('ALTER TABLE incident_reports DROP CONSTRAINT %I', c);
 END LOOP;
END
$drop$;
ALTER TABLE incident_reports ADD CONSTRAINT incident_reports_category_check
 CHECK (category IN ('MEDICATION_ERROR','PATIENT_FALL','WRONG_PATIENT_OR_RECORD','NEEDLESTICK_INJURY','EQUIPMENT_FAILURE','MISSED_OR_DELAYED_CARE','VIOLENCE_OR_ABUSE','NEAR_MISS','PRIVACY_BREACH','OTHER'));

COMMIT;
