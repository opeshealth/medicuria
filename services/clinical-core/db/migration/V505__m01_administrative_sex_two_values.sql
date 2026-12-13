-- MEDICURIA V505 - M01 administrative sex has two values: male and female. Forward-only; V211 is not edited (it may already be applied).
-- Owner decision 2026-12-13: "platform have only two sexes. male and female. not three or four. when it comes to health, biological sex is not a
-- negotiation." Not yet recorded is not a sex: it is NULL, allowed only where a patient is registered before their details are known (M03 emergency
-- intake) or where the facility switched off the rule 'registration.sex_required' added below. Nothing is guessed: a stored 'unknown' or 'other'
-- becomes NULL (not recorded) and is completed by staff later.
--
-- patient_registration_demographics (the current state, one row per patient): NOT NULL and the 'unknown' default are dropped, 'unknown' and 'other'
-- become NULL, and the CHECK allows only male and female (validated). The table has no trigger that refuses this UPDATE. FORCE ROW LEVEL SECURITY
-- would hide every row from a migration owner that is not a superuser, so it is lifted for the owner only inside this transaction (ACCESS EXCLUSIVE
-- lock) and restored before COMMIT, as operations-core V144 did. No policy or grant changes: the runtime role keeps exactly the rights of R001,
-- R003 and R211.
--
-- patient_demographic_history (append-only superseded states): old rows are NOT rewritten; they stay as recorded. The CHECK is replaced by the
-- two-value one added NOT VALID, so every new row must comply while old rows keep their value. NOT NULL and the default are dropped because a new
-- history row copies the superseded current value, which may now be NULL. Readers map a kept old value to "not recorded" (RegistrationDraft
-- .AdministrativeSex.recordedOrNull).
--
-- Rollback (only while no NULL is stored): restore the V211 CHECKs and NOT NULL DEFAULT 'unknown'; rows converted here cannot be told apart from
-- rows registered without a sex, so the conversion itself is not reversed.
BEGIN;
ALTER TABLE patient_registration_demographics NO FORCE ROW LEVEL SECURITY;

ALTER TABLE patient_registration_demographics DROP CONSTRAINT patient_registration_demographics_administrative_sex_check;
ALTER TABLE patient_registration_demographics ALTER COLUMN administrative_sex DROP DEFAULT;
ALTER TABLE patient_registration_demographics ALTER COLUMN administrative_sex DROP NOT NULL;
UPDATE patient_registration_demographics SET administrative_sex = NULL WHERE administrative_sex IN ('unknown','other');
ALTER TABLE patient_registration_demographics ADD CONSTRAINT patient_registration_demographics_administrative_sex_check
 CHECK (administrative_sex IN ('male','female'));

ALTER TABLE patient_demographic_history DROP CONSTRAINT patient_demographic_history_administrative_sex_check;
ALTER TABLE patient_demographic_history ALTER COLUMN administrative_sex DROP DEFAULT;
ALTER TABLE patient_demographic_history ALTER COLUMN administrative_sex DROP NOT NULL;
ALTER TABLE patient_demographic_history ADD CONSTRAINT patient_demographic_history_administrative_sex_check
 CHECK (administrative_sex IN ('male','female')) NOT VALID;

ALTER TABLE patient_registration_demographics FORCE ROW LEVEL SECURITY;

-- Hospital setting: standard registration records male or female (default on). Off: the sex may be left not recorded and completed later.
-- Emergency intake never needs it. Same keys and defaults as org.medicuria.workflowrules.WorkflowRule (WorkflowRulesPgIntegrationTest compares
-- them). CREATE OR REPLACE keeps the function's owner and the EXECUTE grant of R504.
CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS $c$
 VALUES
  -- M03 triage and the doctor's queue
  ('triage.first_look_before_call', true),          -- a routine patient is called only after a first look
  ('triage.payment_before_consultation', true),     -- a routine patient is called and reaches the doctor only once payment is cleared (emergencies never wait)
  ('triage.triage_before_consultation', true),      -- a routine patient reaches the doctor's queue only through triage
  ('triage.signed_assessment_before_consultation', true), -- ... and only once the nurse has signed the assessment
  -- M01 registration
  ('registration.sex_required', true)               -- standard registration records male or female (emergency intake never needs it)
$c$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
COMMIT;
