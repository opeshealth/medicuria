-- MEDICURIA V1152 - M03 reception: an emergency visit may defer payment (never triage), as a hospital setting stamped on the arrival.
-- 1. New workflow rule reception.emergency_visit_bypasses_payment (default OFF). The catalogue below is V513's plus this rule; the same key and
--    default are in org.medicuria.workflowrules.WorkflowRule (WorkflowRulesPgIntegrationTest fails when they differ). Changes go through the
--    existing audited endpoint POST /api/v1/clinical/workflow-rules/{ruleKey} (append-only clinical_workflow_rules).
-- 2. consultation_arrivals gains the stamp: when the desk confirms identity (AWAITING_IDENTITY -> REGISTERED) the database itself reads the rule
--    for the row's facility and records it (emergency_payment_bypass_allowed). payment_deferred is true only when the stamp is on AND the visit is
--    an emergency (visit_type EMERGENCY or payment_intent EMERGENCY_PAY_LATER); the author and time are the identifying actor and time. Java never
--    writes these columns (no UPDATE grant): the trigger does, and keeps them unchanged afterwards, so a later rule change never rewrites a visit.
--    The consultation gate (ConsultationEligibility) treats a deferred arrival as payment cleared for that point only; triage and the signed
--    assessment are still required (patient safety: this setting never bypasses triage).
-- Rollback: DROP TRIGGER consultation_arrivals_payment_deferral ON consultation_arrivals; DROP FUNCTION consultation_arrivals_payment_deferral();
--   ALTER TABLE consultation_arrivals DROP COLUMN emergency_payment_bypass_allowed, DROP COLUMN payment_deferred, DROP COLUMN payment_deferred_by,
--   DROP COLUMN payment_deferred_at, DROP COLUMN identified_by; restore the V513 catalogue function.
CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS $c$
 VALUES
  -- M03 triage and the doctor's queue
  ('triage.first_look_before_call', true),          -- a routine patient is called only after a first look
  ('triage.payment_before_consultation', true),     -- a routine patient is called and reaches the doctor only once payment is cleared (emergencies never wait)
  ('triage.triage_before_consultation', true),      -- a routine patient reaches the doctor's queue only through triage
  ('triage.signed_assessment_before_consultation', true), -- ... and only once the nurse has signed the assessment
  -- M01 registration
  ('registration.sex_required', true),              -- standard registration records male or female (emergency intake never needs it)
  -- M05 notes (V513)
  ('note.second_review_required', false),           -- a note needs a second person's review before signing; off: the author may sign alone (with the single-sign capability)
  -- M03 reception (V1152)
  ('reception.emergency_visit_bypasses_payment', false) -- an emergency visit confirmed at reception waits for triage but not for the cashier
$c$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;

ALTER TABLE consultation_arrivals
 ADD COLUMN emergency_payment_bypass_allowed boolean,
 -- The staff member who confirmed identity (stamped by the trigger from updated_by at AWAITING_IDENTITY -> REGISTERED; never rewritten).
 ADD COLUMN identified_by uuid,
 ADD COLUMN payment_deferred boolean NOT NULL DEFAULT false,
 ADD COLUMN payment_deferred_by uuid,
 ADD COLUMN payment_deferred_at timestamptz,
 -- The database enforces the setting, not only Java: a deferral needs the stamped rule, an emergency visit and its author and time.
 ADD CONSTRAINT consultation_arrivals_payment_deferral_rule CHECK (NOT payment_deferred OR (emergency_payment_bypass_allowed IS TRUE
   AND (visit_type = 'EMERGENCY' OR payment_intent = 'EMERGENCY_PAY_LATER') AND payment_deferred_by IS NOT NULL AND payment_deferred_at IS NOT NULL));

CREATE FUNCTION consultation_arrivals_payment_deferral() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP = 'UPDATE' AND OLD.state = 'AWAITING_IDENTITY' AND NEW.state = 'REGISTERED' THEN
  NEW.identified_by := NEW.updated_by;
  -- Stamp the facility's rule as it stands at identification.
  NEW.emergency_payment_bypass_allowed := clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'reception.emergency_visit_bypasses_payment');
  NEW.payment_deferred := NEW.emergency_payment_bypass_allowed AND (NEW.visit_type IS NOT DISTINCT FROM 'EMERGENCY' OR NEW.payment_intent IS NOT DISTINCT FROM 'EMERGENCY_PAY_LATER');
  NEW.payment_deferred_by := CASE WHEN NEW.payment_deferred THEN NEW.updated_by END;
  NEW.payment_deferred_at := CASE WHEN NEW.payment_deferred THEN NEW.updated_at END;
 ELSIF TG_OP = 'UPDATE' THEN
  -- Stamped once: never rewritten by a later update.
  NEW.identified_by := OLD.identified_by;
  NEW.emergency_payment_bypass_allowed := OLD.emergency_payment_bypass_allowed;
  NEW.payment_deferred := OLD.payment_deferred;
  NEW.payment_deferred_by := OLD.payment_deferred_by;
  NEW.payment_deferred_at := OLD.payment_deferred_at;
 ELSE
  -- An arrival recorded with a patient already named carries no visit type: nothing is deferred.
  NEW.identified_by := NULL;
  NEW.emergency_payment_bypass_allowed := NULL;
  NEW.payment_deferred := false;
  NEW.payment_deferred_by := NULL;
  NEW.payment_deferred_at := NULL;
 END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION consultation_arrivals_payment_deferral() FROM PUBLIC;
CREATE TRIGGER consultation_arrivals_payment_deferral BEFORE INSERT OR UPDATE ON consultation_arrivals FOR EACH ROW EXECUTE FUNCTION consultation_arrivals_payment_deferral();

