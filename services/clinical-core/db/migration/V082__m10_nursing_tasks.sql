-- MEDICURIA V082 - M10 inpatient nursing tasks (FHIR R4 Task shape), GATED BUILD (Issue #71). Additive, authority-free (R082 holds grants/policies).
-- Lifecycle: PLANNED -> ASSIGNED (re-assignable) -> PERFORMED -> REVIEWED (independent verification, only where the governed policy marks it)
-- with the exits NOT_DONE (exception with a machine reason code) and CANCELLED. Overdue is NOT a stored state: it is computed from due_at, the
-- policy grace that was snapshotted onto the task at creation, and the database clock. The policy values come from V080 (empty by default);
-- this migration ships no category, grace, priority rule or reason set. Performer = assignee and verifier <> performer are enforced HERE.

CREATE TABLE nursing_tasks (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 task_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 care_plan_id uuid,
 category_system text NOT NULL,
 category_code text NOT NULL,
 category_display text NOT NULL CHECK (length(btrim(category_display)) BETWEEN 1 AND 200),
 description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 500),
 priority text NOT NULL CHECK (priority IN ('ROUTINE','URGENT','ASAP','STAT')),   -- HL7 FHIR request-priority; no clinical meaning is assigned here
 status text NOT NULL CHECK (status IN ('PLANNED','ASSIGNED','PERFORMED','REVIEWED','NOT_DONE','CANCELLED')),
 due_at timestamptz NOT NULL,
 -- snapshot of the ACTIVE governed policy at creation (immutable on the task)
 policy_id uuid NOT NULL,
 policy_version integer NOT NULL CHECK (policy_version >= 1),
 grace_seconds integer NOT NULL CHECK (grace_seconds >= 0),
 is_critical boolean NOT NULL,
 requires_verification boolean NOT NULL,
 escalate_after_seconds integer CHECK (escalate_after_seconds IS NULL OR escalate_after_seconds >= 0),
 assigned_to uuid,
 assigned_by uuid,
 assigned_at timestamptz,
 assignment_shift_id uuid,
 outcome_by uuid,
 outcome_at timestamptz,
 outcome_shift_id uuid,
 outcome_note text CHECK (outcome_note IS NULL OR length(btrim(outcome_note)) BETWEEN 1 AND 500),
 exception_reason_code text CHECK (exception_reason_code IS NULL OR exception_reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 verified_by uuid,
 verified_at timestamptz,
 cancelled_by uuid,
 cancelled_at timestamptz,
 cancel_reason_code text CHECK (cancel_reason_code IS NULL OR cancel_reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 escalated_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK (version >= 1),
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, task_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 FOREIGN KEY (tenant_id, facility_id, care_plan_id) REFERENCES nursing_care_plans(tenant_id, facility_id, plan_id),
 FOREIGN KEY (tenant_id, facility_id, policy_id) REFERENCES nursing_task_policies(tenant_id, facility_id, policy_id),
 CHECK (is_critical = (escalate_after_seconds IS NOT NULL)),
 CHECK ((status = 'PLANNED') = (assigned_to IS NULL) OR status = 'CANCELLED'),
 CHECK (assigned_to IS NULL OR (assigned_by IS NOT NULL AND assigned_at IS NOT NULL AND assignment_shift_id IS NOT NULL)),
 CHECK ((status IN ('PERFORMED','REVIEWED','NOT_DONE')) = (outcome_by IS NOT NULL AND outcome_at IS NOT NULL AND outcome_shift_id IS NOT NULL)),
 CHECK (outcome_by IS NULL OR outcome_by = assigned_to),                 -- only the assignee records the outcome
 CHECK ((status = 'NOT_DONE') = (exception_reason_code IS NOT NULL)),
 CHECK ((status = 'REVIEWED') = (verified_by IS NOT NULL AND verified_at IS NOT NULL)),
 CHECK (verified_by IS NULL OR (verified_by <> outcome_by AND requires_verification)),   -- independent verification, only where marked
 CHECK ((status = 'CANCELLED') = (cancelled_by IS NOT NULL AND cancelled_at IS NOT NULL AND cancel_reason_code IS NOT NULL)),
 CHECK (escalated_at IS NULL OR is_critical)
);
CREATE INDEX nursing_tasks_open_idx ON nursing_tasks(tenant_id, facility_id, due_at) WHERE status IN ('PLANNED','ASSIGNED');
CREATE INDEX nursing_tasks_verify_idx ON nursing_tasks(tenant_id, facility_id, outcome_at) WHERE status = 'PERFORMED' AND requires_verification;
CREATE INDEX nursing_tasks_encounter_idx ON nursing_tasks(tenant_id, facility_id, encounter_id, status);
CREATE INDEX nursing_tasks_assignee_idx ON nursing_tasks(tenant_id, facility_id, assigned_to, status);
ALTER TABLE nursing_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE nursing_tasks FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nursing_tasks FROM PUBLIC;

CREATE FUNCTION nursing_tasks_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'nursing tasks are never deleted' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.task_id,NEW.command_id,NEW.patient_id,NEW.encounter_id,NEW.care_plan_id,NEW.category_system,NEW.category_code,NEW.category_display,NEW.description,NEW.priority,NEW.due_at,NEW.policy_id,NEW.policy_version,NEW.grace_seconds,NEW.is_critical,NEW.requires_verification,NEW.escalate_after_seconds,NEW.authorization_ref,NEW.created_by,NEW.created_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.task_id,OLD.command_id,OLD.patient_id,OLD.encounter_id,OLD.care_plan_id,OLD.category_system,OLD.category_code,OLD.category_display,OLD.description,OLD.priority,OLD.due_at,OLD.policy_id,OLD.policy_version,OLD.grace_seconds,OLD.is_critical,OLD.requires_verification,OLD.escalate_after_seconds,OLD.authorization_ref,OLD.created_by,OLD.created_at) THEN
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
 RETURN NEW;
END
$guard$;
CREATE TRIGGER nursing_tasks_guard BEFORE UPDATE OR DELETE ON nursing_tasks FOR EACH ROW EXECUTE FUNCTION nursing_tasks_guard();

-- Append-only per-task ledger (who did what, when, on which shift, under which authorization reference). Never updated, never deleted.
CREATE TABLE nursing_task_events (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 task_id uuid NOT NULL,
 seq integer NOT NULL CHECK (seq >= 1),
 command_id uuid NOT NULL,
 event_type text NOT NULL CHECK (event_type IN ('CREATED','ASSIGNED','REASSIGNED','PERFORMED','NOT_DONE','VERIFIED','CANCELLED','ESCALATED')),
 actor_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL,
 shift_id uuid,
 target_actor_id uuid,
 reason_code text CHECK (reason_code IS NULL OR reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 PRIMARY KEY (tenant_id, facility_id, task_id, seq),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, task_id) REFERENCES nursing_tasks(tenant_id, facility_id, task_id)
);
ALTER TABLE nursing_task_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE nursing_task_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nursing_task_events FROM PUBLIC;
CREATE FUNCTION nursing_task_events_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 RAISE EXCEPTION 'the nursing task ledger is append-only' USING ERRCODE = '23514';
END
$guard$;
CREATE TRIGGER nursing_task_events_guard BEFORE UPDATE OR DELETE ON nursing_task_events FOR EACH ROW EXECUTE FUNCTION nursing_task_events_guard();
