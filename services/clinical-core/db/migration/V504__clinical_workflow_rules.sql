-- MEDICURIA V504 - hospital workflow rules: every two-person check and workflow blocker of the clinical service is a hospital setting.
-- Owner instruction 2026-12-12: "Make all the 2 person verifications configurable ... every blocker or verification should be configurable not
-- hardcoded." The triage second-clinician check is already a setting in clinical_order_flow_settings (V503) and is not repeated here. Each rule is on or off per facility. Without a row the catalogue default below applies; a change is a new version with its author,
-- time and reason (the table is its own audit trail) and applies to the next action at once.
-- What is not a rule and stays fixed: sign-in, role permissions, tenant and facility isolation, row-level security, audit and outbox, replay and
-- revision checks, and the rule that nobody grants privileges to themselves.
--
-- The catalogue is a function, not a table, so a later migration adds a rule with CREATE OR REPLACE. org.medicuria.workflowrules.WorkflowRule
-- holds the same keys and defaults; WorkflowRulesPgIntegrationTest fails when the two differ.
CREATE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS $c$
 VALUES
  -- M03 triage and the doctor's queue
  ('triage.first_look_before_call', true),          -- a routine patient is called only after a first look
  ('triage.payment_before_consultation', true),     -- a routine patient is called and reaches the doctor only once payment is cleared (emergencies never wait)
  ('triage.triage_before_consultation', true),      -- a routine patient reaches the doctor's queue only through triage
  ('triage.signed_assessment_before_consultation', true) -- ... and only once the nurse has signed the assessment
$c$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;

CREATE TABLE clinical_workflow_rules (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 rule_key text NOT NULL CHECK (rule_key ~ '^[a-z][a-z0-9_]{1,30}\.[a-z][a-z0-9_]{2,62}$'),
 version bigint NOT NULL CHECK (version > 0),
 command_id uuid NOT NULL,
 enabled boolean NOT NULL,
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, rule_key, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE FUNCTION clinical_workflow_rules_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'workflow rules are append-only' USING ERRCODE = '23514'; END IF;
 IF NOT EXISTS (SELECT 1 FROM clinical_workflow_rule_catalogue() k WHERE k.rule_key = NEW.rule_key) THEN
  RAISE EXCEPTION 'unknown workflow rule %', NEW.rule_key USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER clinical_workflow_rules_guard BEFORE INSERT OR UPDATE OR DELETE ON clinical_workflow_rules FOR EACH ROW EXECUTE FUNCTION clinical_workflow_rules_guard();
ALTER TABLE clinical_workflow_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinical_workflow_rules FORCE ROW LEVEL SECURITY;
REVOKE ALL ON clinical_workflow_rules FROM PUBLIC;
REVOKE ALL ON FUNCTION clinical_workflow_rules_guard() FROM PUBLIC;

-- The rule in force for a facility, as Java and the database guards read it. The caller's row scope applies (R504). An unknown key is an error,
-- never a silent default, so a misspelt rule cannot switch a check off.
CREATE FUNCTION clinical_workflow_rule_on(p_tenant uuid, p_facility uuid, p_key text) RETURNS boolean LANGUAGE plpgsql STABLE AS $f$
DECLARE d boolean; v boolean;
BEGIN
 SELECT k.default_on INTO d FROM clinical_workflow_rule_catalogue() k WHERE k.rule_key = p_key;
 IF d IS NULL THEN RAISE EXCEPTION 'unknown workflow rule %', p_key USING ERRCODE = '22023'; END IF;
 SELECT r.enabled INTO v FROM clinical_workflow_rules r WHERE r.tenant_id = p_tenant AND r.facility_id = p_facility AND r.rule_key = p_key ORDER BY r.version DESC LIMIT 1;
 RETURN COALESCE(v, d);
END $f$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_on(uuid, uuid, text) FROM PUBLIC;

-- The new table is covered by the M39 cell write fence (V145).
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
