-- MEDICURIA V661 - M04 ward task rules (drawn Ward settings: "Propose a rule", "Retire the rule").
-- A rule says, for a task category, how many minutes before it is overdue, whether it is critical (escalates, and after how many minutes
-- overdue) and whether a second nurse must verify it, citing the hospital policy document. One person proposes; a different person
-- approves before it applies (nobody approves their own proposal: a safety rule, not a setting). An active rule is retired with a reason;
-- tasks already open keep the rule they were created under. Every change writes a ward_task_rule_events row in the same transaction.
CREATE TABLE ward_task_rules (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 rule_id uuid NOT NULL,
 command_id uuid NOT NULL,
 category_code text NOT NULL CHECK (category_code ~ '^[A-Z][A-Z0-9_]{1,39}$'),
 minutes_before_overdue integer NOT NULL CHECK (minutes_before_overdue BETWEEN 1 AND 10080),
 critical boolean NOT NULL,
 escalate_after_minutes integer CHECK (escalate_after_minutes IS NULL OR escalate_after_minutes BETWEEN 1 AND 10080),
 second_nurse_verifies boolean NOT NULL,
 policy_reference text NOT NULL CHECK (length(btrim(policy_reference)) BETWEEN 1 AND 200),
 state text NOT NULL CHECK (state IN ('PROPOSED','ACTIVE','DECLINED','RETIRED')),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL,
 decided_by uuid,
 decided_at timestamptz,
 retired_by uuid,
 retired_at timestamptz,
 retire_reason text CHECK (retire_reason IS NULL OR length(btrim(retire_reason)) BETWEEN 1 AND 500),
 version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
 PRIMARY KEY (tenant_id, facility_id, rule_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 CHECK (NOT critical OR escalate_after_minutes IS NOT NULL),
 -- Nobody approves their own proposal.
 CHECK (decided_by IS NULL OR decided_by <> proposed_by),
 CHECK ((state = 'PROPOSED') = (decided_by IS NULL)),
 CHECK ((state = 'RETIRED') = (retired_by IS NOT NULL AND retire_reason IS NOT NULL))
);
-- At most one active rule per category.
CREATE UNIQUE INDEX ward_task_rules_one_active ON ward_task_rules (tenant_id, facility_id, category_code) WHERE state = 'ACTIVE';

CREATE TABLE ward_task_rule_events (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 event_id uuid NOT NULL,
 rule_id uuid NOT NULL,
 command_id uuid NOT NULL,
 action text NOT NULL CHECK (action IN ('PROPOSE','APPROVE','DECLINE','RETIRE')),
 actor_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL,
 reason text,
 PRIMARY KEY (tenant_id, facility_id, event_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, rule_id) REFERENCES ward_task_rules(tenant_id, facility_id, rule_id)
);

-- Only the documented transitions; the content of a rule never changes after it is proposed.
CREATE FUNCTION ward_task_rules_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'ward task rules are never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.state <> 'PROPOSED' OR NEW.version <> 1 THEN RAISE EXCEPTION 'a ward task rule starts as PROPOSED' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 IF (NEW.tenant_id, NEW.facility_id, NEW.rule_id, NEW.command_id, NEW.category_code, NEW.minutes_before_overdue, NEW.critical,
     NEW.escalate_after_minutes, NEW.second_nurse_verifies, NEW.policy_reference, NEW.proposed_by, NEW.proposed_at)
    IS DISTINCT FROM (OLD.tenant_id, OLD.facility_id, OLD.rule_id, OLD.command_id, OLD.category_code, OLD.minutes_before_overdue, OLD.critical,
     OLD.escalate_after_minutes, OLD.second_nurse_verifies, OLD.policy_reference, OLD.proposed_by, OLD.proposed_at) THEN
  RAISE EXCEPTION 'a ward task rule is not edited; propose a new one' USING ERRCODE = '23514';
 END IF;
 IF NOT ((OLD.state = 'PROPOSED' AND NEW.state IN ('ACTIVE','DECLINED')) OR (OLD.state = 'ACTIVE' AND NEW.state = 'RETIRED')) THEN
  RAISE EXCEPTION 'ward task rule cannot go from % to %', OLD.state, NEW.state USING ERRCODE = '23514';
 END IF;
 IF NEW.version <> OLD.version + 1 THEN RAISE EXCEPTION 'ward task rule version must advance by one' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER ward_task_rules_guard BEFORE INSERT OR UPDATE OR DELETE ON ward_task_rules FOR EACH ROW EXECUTE FUNCTION ward_task_rules_guard();
CREATE FUNCTION ward_task_rule_events_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN RAISE EXCEPTION 'ward task rule events are append-only' USING ERRCODE = '23514'; END $g$;
CREATE TRIGGER ward_task_rule_events_guard BEFORE UPDATE OR DELETE ON ward_task_rule_events FOR EACH ROW EXECUTE FUNCTION ward_task_rule_events_guard();

ALTER TABLE ward_task_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE ward_task_rules FORCE ROW LEVEL SECURITY;
ALTER TABLE ward_task_rule_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE ward_task_rule_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ward_task_rules, ward_task_rule_events FROM PUBLIC;
REVOKE ALL ON FUNCTION ward_task_rules_guard(), ward_task_rule_events_guard() FROM PUBLIC;

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
