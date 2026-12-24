-- MEDICURIA V1220 - who approves a critical limit for vital signs is a hospital rule (owner, 22 December 2026: who may approve is a setting, with
-- the workable option as the default). V050 always asked for two people, so a hospital with one clinical lead could never set a limit.
-- 1. New workflow rule observation.policy_second_person, OFF by default: the person who proposes a limit may also activate or reject it. Each step still
--    needs its own right (observation:policy_propose, observation:policy_review), the source stays mandatory and the row names who did what.
-- 2. The database keeps the "not the same person" check and lets it read the rule in force, STAMPED on the row by the trigger of V1219. Rows reviewed before this migration have
--    no stamp and keep the check as it was.
-- 3. The catalogue is V1219's plus this rule.
-- No limit is inserted: a clinician enters every value. The check on quarantined measurements is not touched.
-- Rollback: switch the rule on (one new version); rows already written keep their stamp. Alert events of triage escalations: R1220.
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
  ('prescription.unknown_inputs_doctor_may_proceed', true), -- the same prescriber may go on after naming the safety information that is missing (V1217)
  -- M04 admission (V1216)
  ('admission.consent_required', false),            -- a bed is given only once the patient's consent to admission is recorded
  -- The doctor finishes alone (V1219): every rule below is off until a hospital wants a second person at that step
  ('note.registration_before_signing', false),      -- M05: the signer's professional registration is recorded and checked before a note is signed
  ('encounter.admission_second_person', false),     -- M04: somebody else approves the admission the doctor asked for
  ('encounter.transfer_second_person', false),      -- M04: somebody else accepts the transfer the doctor asked for
  ('encounter.outcome_second_person', false),       -- M04: somebody else confirms the outcome of a stay (discharge, death ...)
  ('emergency.outcome_second_person', false),       -- M03: somebody else confirms the outcome of an emergency case
  ('observation.verification_second_person', false),-- M06: somebody else verifies a measurement
  ('observation.alert_second_person', false),       -- M06: somebody else acknowledges the alert of a critical measurement
  ('observation.policy_second_person', false),      -- M06: somebody else approves a critical limit or another measurement rule (V1220)
  ('allergy.reconciliation_second_person', false),  -- M07: somebody else confirms the allergy reconciliation
  ('medication.reconciliation_second_person', false),-- M08: somebody else confirms the medicines reconciliation
  ('medication.high_alert_second_check', false),    -- M08: somebody else checks a high-alert prescription before it is signed
  ('imaging.report_second_reader', false)           -- M12: a second reader verifies the imaging report
$c$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;

-- The V050 check has a generated name: find it by what it says, and stop if it is not there exactly once.
DO $d$
DECLARE names text[];
BEGIN
 SELECT array_agg(conname::text) INTO names FROM pg_constraint WHERE conrelid = 'observation_policy_versions'::regclass AND contype = 'c' AND position('reviewed_by <> proposed_by' IN pg_get_constraintdef(oid)) > 0;
 IF names IS NULL OR cardinality(names) <> 1 THEN RAISE EXCEPTION 'expected one same-person check on observation_policy_versions, found %', names; END IF;
 EXECUTE format('ALTER TABLE observation_policy_versions DROP CONSTRAINT %I', names[1]);
END
$d$;
ALTER TABLE observation_policy_versions ADD COLUMN second_person_required boolean;
CREATE TRIGGER a_second_person_stamp BEFORE INSERT OR UPDATE ON observation_policy_versions FOR EACH ROW EXECUTE FUNCTION clinical_second_person_stamp('observation.policy_second_person','reviewed_by');
ALTER TABLE observation_policy_versions ADD CONSTRAINT observation_policy_second_person CHECK (reviewed_by IS NULL OR reviewed_by <> proposed_by OR second_person_required IS FALSE);
COMMIT;
