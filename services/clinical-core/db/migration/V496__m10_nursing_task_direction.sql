-- MEDICURIA V496 - M10 nursing tasks directed by the head of department or an administrator, GATED BUILD (Issue #71). Additive, authority-free
-- (R496 holds grants/policies). Extends the V082 task (never replaces it):
--  * a task may be WARD-LEVEL (ward_id, no patient and no stay) or, as before, for a patient on a stay; never neither;
--  * instructions: free text from the person who assigns, separate from the short task description;
--  * acceptance: the assigned nurse accepts the task (accepted_by = assigned_to). A reassignment clears it; a handover transfer
--    (see V497) records the receiving nurse as the new assignee and as having accepted, because she acknowledged the handover;
--  * handover_id: the last handover that moved the task to another nurse.
-- Two new ledger event types: ACCEPTED and HANDED_OVER. Nothing clinical is shipped: no category, instruction, priority rule or reason set.

ALTER TABLE nursing_tasks ADD COLUMN ward_id uuid;
ALTER TABLE nursing_tasks ADD COLUMN instructions text CHECK (instructions IS NULL OR length(btrim(instructions)) BETWEEN 1 AND 2000);
ALTER TABLE nursing_tasks ADD COLUMN accepted_by uuid;
ALTER TABLE nursing_tasks ADD COLUMN accepted_at timestamptz;
ALTER TABLE nursing_tasks ADD COLUMN handover_id uuid;
ALTER TABLE nursing_tasks ALTER COLUMN patient_id DROP NOT NULL;
ALTER TABLE nursing_tasks ALTER COLUMN encounter_id DROP NOT NULL;
ALTER TABLE nursing_tasks ADD CONSTRAINT nursing_tasks_subject_check CHECK ((patient_id IS NULL) = (encounter_id IS NULL) AND (patient_id IS NOT NULL OR ward_id IS NOT NULL));
ALTER TABLE nursing_tasks ADD CONSTRAINT nursing_tasks_ward_plan_check CHECK (patient_id IS NOT NULL OR care_plan_id IS NULL);
ALTER TABLE nursing_tasks ADD CONSTRAINT nursing_tasks_ward_fk FOREIGN KEY (tenant_id, facility_id, ward_id) REFERENCES ward_units(tenant_id, facility_id, ward_id);
ALTER TABLE nursing_tasks ADD CONSTRAINT nursing_tasks_acceptance_check CHECK ((accepted_by IS NULL) = (accepted_at IS NULL) AND (accepted_by IS NULL OR accepted_by = assigned_to));
CREATE INDEX nursing_tasks_ward_idx ON nursing_tasks(tenant_id, facility_id, ward_id, due_at) WHERE ward_id IS NOT NULL;
CREATE INDEX nursing_tasks_assigner_idx ON nursing_tasks(tenant_id, facility_id, assigned_by, due_at) WHERE assigned_by IS NOT NULL;

-- The V082 guard, extended: the new definition columns are immutable; acceptance is set once per assignment and only while ASSIGNED.
CREATE OR REPLACE FUNCTION nursing_tasks_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'nursing tasks are never deleted' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.task_id,NEW.command_id,NEW.patient_id,NEW.encounter_id,NEW.care_plan_id,NEW.category_system,NEW.category_code,NEW.category_display,NEW.description,NEW.priority,NEW.due_at,NEW.policy_id,NEW.policy_version,NEW.grace_seconds,NEW.is_critical,NEW.requires_verification,NEW.escalate_after_seconds,NEW.authorization_ref,NEW.created_by,NEW.created_at,NEW.ward_id,NEW.instructions)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.task_id,OLD.command_id,OLD.patient_id,OLD.encounter_id,OLD.care_plan_id,OLD.category_system,OLD.category_code,OLD.category_display,OLD.description,OLD.priority,OLD.due_at,OLD.policy_id,OLD.policy_version,OLD.grace_seconds,OLD.is_critical,OLD.requires_verification,OLD.escalate_after_seconds,OLD.authorization_ref,OLD.created_by,OLD.created_at,OLD.ward_id,OLD.instructions) THEN
  RAISE EXCEPTION 'task definition is immutable' USING ERRCODE = '23514';
 END IF;
 IF OLD.status IN ('REVIEWED','NOT_DONE','CANCELLED') OR (OLD.status = 'PERFORMED' AND NEW.status <> 'REVIEWED') THEN
  RAISE EXCEPTION 'a finished task is final' USING ERRCODE = '23514';
 END IF;
 IF NEW.version <> OLD.version + 1 THEN RAISE EXCEPTION 'optimistic version must advance by one' USING ERRCODE = '23514'; END IF;
 IF NOT ((OLD.status = 'PLANNED' AND NEW.status IN ('PLANNED','ASSIGNED','CANCELLED'))
      OR (OLD.status = 'ASSIGNED' AND NEW.status IN ('ASSIGNED','PERFORMED','NOT_DONE','CANCELLED'))
      OR (OLD.status = 'PERFORMED' AND NEW.status = 'REVIEWED')) THEN
  RAISE EXCEPTION 'invalid task transition % -> %', OLD.status, NEW.status USING ERRCODE = '23514';
 END IF;
 IF OLD.escalated_at IS NOT NULL AND NEW.escalated_at IS DISTINCT FROM OLD.escalated_at THEN
  RAISE EXCEPTION 'escalation is set once' USING ERRCODE = '23514';
 END IF;
 IF OLD.status = 'PERFORMED' AND ROW(NEW.assigned_to,NEW.outcome_by,NEW.outcome_at,NEW.outcome_note) IS DISTINCT FROM ROW(OLD.assigned_to,OLD.outcome_by,OLD.outcome_at,OLD.outcome_note) THEN
  RAISE EXCEPTION 'the recorded outcome is final' USING ERRCODE = '23514';
 END IF;
 -- acceptance: recorded once per assignment, only on an ASSIGNED task; a new assignee starts unaccepted unless a handover records it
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

-- ledger: the two new event types (the V082 inline CHECK is replaced by a named one)
DO $drop$
DECLARE c text;
BEGIN
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = 'nursing_task_events'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%event_type%' LOOP
  EXECUTE format('ALTER TABLE nursing_task_events DROP CONSTRAINT %I', c);
 END LOOP;
END
$drop$;
ALTER TABLE nursing_task_events ADD CONSTRAINT nursing_task_events_type_check
 CHECK (event_type IN ('CREATED','ASSIGNED','REASSIGNED','ACCEPTED','PERFORMED','NOT_DONE','VERIFIED','CANCELLED','ESCALATED','HANDED_OVER'));
