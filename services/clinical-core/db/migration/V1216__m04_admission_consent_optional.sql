-- MEDICURIA V1216 - M04: a recorded consent to admission is a hospital setting, off by default (owner, 22 December 2026: consent never holds up care).
-- New workflow rule admission.consent_required. The catalogue below is V1211's plus this rule; the same key and default are in
-- org.medicuria.workflowrules.WorkflowRule. Consents already recorded stay; they can still be recorded while the rule is off.
-- Rollback: restore the V1211 catalogue.
BEGIN;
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
  ('reception.emergency_visit_bypasses_payment', false), -- an emergency visit confirmed at reception waits for triage but not for the cashier
  -- M08 prescribing (V1211)
  ('prescription.allergies_read_before_signing', true), -- the prescriber confirms having read the recorded allergies before signing
  -- M04 admission (V1216)
  ('admission.consent_required', false)             -- a bed is given only once the patient's consent to admission is recorded
$c$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
COMMIT;
