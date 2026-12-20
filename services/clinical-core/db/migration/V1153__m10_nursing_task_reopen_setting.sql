-- MEDICURIA V1153 - M10: who may reopen a PERFORMED nursing task is a facility setting (owner decision 20 Dec, made configurable).
-- Setting m10.taskReopen.allowedBy (registers/facility-settings.d/nursing-task-reopen.json):
--   OUTCOME_AUTHOR_OR_SUPERVISOR (install default, the V1147 behaviour): the nurse who recorded the outcome, or a supervisor
--                                 holding nursing_task:cancel
--   OUTCOME_AUTHOR_ONLY           only the nurse who recorded the outcome
--   SUPERVISOR_ONLY               only a supervisor holding nursing_task:cancel
--   DISABLED                      a recorded outcome can never be taken back
-- Stored per facility as append-only versions (author, time, reason), like nursing_task_reminder_settings (V613). Without a row the
-- default applies. The Java service (NursingTaskJdbc.reopen) enforces the rule; the database enforces the same rule: the reopen
-- stamps the rule it applied on the task row (reopen_rule) and the guard below refuses the reopen when the stamp is not the rule in
-- force, when the rule is DISABLED, or when OUTCOME_AUTHOR_ONLY and the session actor did not record the outcome. (A capability
-- such as nursing_task:cancel is not visible to the database, so SUPERVISOR_ONLY is enforced in Java only.)
BEGIN;

CREATE TABLE nursing_task_reopen_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version > 0),
 command_id uuid NOT NULL,
 allowed_by text NOT NULL CHECK (allowed_by IN ('OUTCOME_AUTHOR_OR_SUPERVISOR','OUTCOME_AUTHOR_ONLY','SUPERVISOR_ONLY','DISABLED')),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE FUNCTION nursing_task_reopen_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'task reopen settings are append-only' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER nursing_task_reopen_settings_guard BEFORE UPDATE OR DELETE ON nursing_task_reopen_settings FOR EACH ROW EXECUTE FUNCTION nursing_task_reopen_settings_guard();
ALTER TABLE nursing_task_reopen_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE nursing_task_reopen_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nursing_task_reopen_settings FROM PUBLIC;
REVOKE ALL ON FUNCTION nursing_task_reopen_settings_guard() FROM PUBLIC;

-- the rule applied by the last reopen of this task (NULL until a task is first reopened)
ALTER TABLE nursing_tasks ADD COLUMN reopen_rule text
 CHECK (reopen_rule IS NULL OR reopen_rule IN ('OUTCOME_AUTHOR_OR_SUPERVISOR','OUTCOME_AUTHOR_ONLY','SUPERVISOR_ONLY'));

CREATE FUNCTION nursing_tasks_reopen_rule_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE rule text; actor uuid;
BEGIN
 IF OLD.status = 'PERFORMED' AND NEW.status = 'ASSIGNED' THEN
  SELECT s.allowed_by INTO rule FROM nursing_task_reopen_settings s
   WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id ORDER BY s.version DESC LIMIT 1;
  rule := COALESCE(rule, 'OUTCOME_AUTHOR_OR_SUPERVISOR');
  IF rule = 'DISABLED' THEN RAISE EXCEPTION 'reopening a performed task is switched off at this facility' USING ERRCODE = '23514'; END IF;
  IF NEW.reopen_rule IS DISTINCT FROM rule THEN RAISE EXCEPTION 'a reopen must stamp the reopen rule in force' USING ERRCODE = '23514'; END IF;
  actor := NULLIF(current_setting('app.actor_id', true), '')::uuid;
  IF rule = 'OUTCOME_AUTHOR_ONLY' AND actor IS NOT NULL AND actor IS DISTINCT FROM OLD.outcome_by THEN
   RAISE EXCEPTION 'only the nurse who recorded the outcome may reopen this task' USING ERRCODE = '23514';
  END IF;
 ELSIF NEW.reopen_rule IS DISTINCT FROM OLD.reopen_rule THEN
  RAISE EXCEPTION 'the reopen rule is stamped only by a reopen' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER nursing_tasks_reopen_rule_guard BEFORE UPDATE ON nursing_tasks FOR EACH ROW EXECUTE FUNCTION nursing_tasks_reopen_rule_guard();
REVOKE ALL ON FUNCTION nursing_tasks_reopen_rule_guard() FROM PUBLIC;

COMMIT;
