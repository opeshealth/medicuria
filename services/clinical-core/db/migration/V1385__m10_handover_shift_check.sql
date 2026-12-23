-- MEDICURIA V1385 - M10: a handover without a verified shift is the hospital's choice, and a nurse whom HR has stopped hands over nothing.
-- V1240 let a handover go on without a published shift. Two things are added:
--  * the workflow rule nursing.handover_without_verified_shift, ON by default (work never stops on an empty roster). Off: the sender, and the
--    receiver who accepts or refuses, need a published shift. Taking back one's own handover never needs one.
--  * what the roster answered is written on the row: VERIFIED, NOT_ON_ROSTER or ROSTER_UNREADABLE. The answer WITHHELD (HR has suspended the
--    person, they have left, or their licence has run out) is never accepted, whatever the rule says.
-- The database stamps the rule in force on the row and checks the row against it. NOT_STATED is written by the database for a service of an earlier
-- release, so the wards can still hand over during an update or after going back; it follows the rule like the others.
-- Rows written before this file keep an empty answer. Grants: R1385. Rollback: the rule; no existing row is changed.
BEGIN;
-- The catalogue is V1249's plus one rule. The migration stops if another rule would be lost or change its default.
CREATE TEMPORARY TABLE rules_before_v1385 ON COMMIT DROP AS SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue();
CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS $c$
 VALUES
  -- M03 triage and the doctor's queue
  ('triage.first_look_before_call', true),          -- a routine patient is called only after a first look
  ('triage.payment_before_consultation', true),     -- a routine patient is called and reaches the doctor only once payment is cleared (emergencies never wait)
  ('triage.triage_before_consultation', true),      -- a routine patient reaches the doctor's queue only through triage
  ('triage.signed_assessment_before_consultation', true), -- ... and only once the nurse has signed the assessment
  ('triage.emergency_handover_same_person', true),  -- the person who sent an emergency handover may also accept it (V1231)
  -- M01 registration
  ('registration.sex_required', true),              -- standard registration records male or female (emergency intake never needs it)
  -- M05 notes (V513)
  ('note.second_review_required', false),           -- a note needs a second person's review before signing; off: the author may sign alone (with the single-sign capability)
  -- M03 reception (V1152; on by default since V1231)
  ('reception.emergency_visit_bypasses_payment', true), -- an emergency visit confirmed at reception waits for triage but not for the cashier
  -- M08 prescribing (V1211, V1217)
  ('prescription.allergies_read_before_signing', true), -- the prescriber confirms having read the recorded allergies before signing
  ('prescription.unknown_inputs_doctor_may_proceed', true), -- safety information is missing: the same prescriber may go on by naming what is missing
  -- M04 admission (V1216, V1222)
  ('admission.consent_required', false),            -- a bed is given only once the patient's consent to admission is recorded
  ('admission.ward_grant_required', false),         -- a patient is placed only by a person named for that ward; off: by any holder of bed:assign
  -- M04 discharge (V1231)
  ('discharge.payment_before_bed_release', true),   -- an unpaid inpatient's bed is freed only once billing is settled; the doctor's discharge, a death and an urgent transfer never wait
  -- Payment before service (V1249)
  ('lab.payment_before_collection', true),          -- a sample is taken only once the test is paid; an admitted patient, an emergency and an urgent order never wait
  -- M10 nursing handover (V1385)
  ('nursing.handover_without_verified_shift', true), -- a handover goes on when no published shift covers the nurse, and says so; off: a published shift is needed
  -- The doctor finishes alone (V1219): every rule below is off until a hospital wants a second person at that step
  ('note.registration_before_signing', false),      -- M05: the signer's professional registration is recorded and checked before a note is signed
  ('encounter.admission_second_person', false),     -- M04: somebody else approves the admission the doctor asked for
  ('encounter.transfer_second_person', false),      -- M04: somebody else accepts the transfer the doctor asked for
  ('encounter.outcome_second_person', false),       -- M04: somebody else confirms the outcome of a stay (discharge, death ...)
  ('emergency.outcome_second_person', false),       -- M03: somebody else confirms the outcome of an emergency case
  ('observation.verification_second_person', false),-- M06: somebody else verifies a measurement
  ('observation.policy_second_person', false),      -- M06: somebody else approves a critical limit or another measurement rule (V1220)
  ('observation.alert_second_person', false),       -- M06: somebody else acknowledges the alert of a critical measurement
  ('allergy.reconciliation_second_person', false),  -- M07: somebody else confirms the allergy reconciliation
  ('medication.reconciliation_second_person', false),-- M08: somebody else confirms the medicines reconciliation
  ('medication.high_alert_second_check', false),    -- M08: somebody else checks a high-alert prescription before it is signed
  ('imaging.report_second_reader', false)           -- M12: a second reader verifies the imaging report
$c$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
DO $same$
BEGIN
 IF EXISTS (SELECT rule_key, default_on FROM rules_before_v1385 EXCEPT SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue()) THEN
  RAISE EXCEPTION 'V1385 would drop or change a workflow rule';
 END IF;
END
$same$;

ALTER TABLE nursing_handovers
 ADD COLUMN sender_shift_check text, ADD COLUMN sender_unverified_allowed boolean,
 ADD COLUMN decision_shift_check text, ADD COLUMN decision_unverified_allowed boolean;
ALTER TABLE nursing_ward_handovers
 ADD COLUMN sender_shift_check text, ADD COLUMN sender_unverified_allowed boolean,
 ADD COLUMN decision_shift_check text, ADD COLUMN decision_unverified_allowed boolean;

-- Stamps the rule once for the sender and once for the decision; neither stamp changes afterwards. Runs before the guards of V515 and V1175.
CREATE FUNCTION nursing_handover_shift_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
DECLARE decided_now boolean;
BEGIN
 IF TG_OP = 'INSERT' THEN
  NEW.sender_shift_check := COALESCE(NEW.sender_shift_check, CASE WHEN NEW.sender_shift_id IS NULL THEN 'NOT_STATED' ELSE 'VERIFIED' END);
  NEW.sender_unverified_allowed := clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'nursing.handover_without_verified_shift');
  decided_now := NEW.decided_by IS NOT NULL;
 ELSE
  NEW.sender_shift_check := OLD.sender_shift_check;
  NEW.sender_unverified_allowed := OLD.sender_unverified_allowed;
  decided_now := NEW.decided_by IS NOT NULL AND OLD.decided_by IS NULL;
 END IF;
 IF decided_now THEN
  NEW.decision_shift_check := COALESCE(NEW.decision_shift_check, CASE WHEN NEW.decision_shift_id IS NULL THEN 'NOT_STATED' ELSE 'VERIFIED' END);
  NEW.decision_unverified_allowed := clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'nursing.handover_without_verified_shift');
 ELSIF TG_OP = 'INSERT' THEN
  NEW.decision_shift_check := NULL; NEW.decision_unverified_allowed := NULL;
 ELSE
  NEW.decision_shift_check := OLD.decision_shift_check; NEW.decision_unverified_allowed := OLD.decision_unverified_allowed;
 END IF;
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION nursing_handover_shift_stamp() FROM PUBLIC;
CREATE TRIGGER a_handover_shift_stamp BEFORE INSERT OR UPDATE ON nursing_handovers FOR EACH ROW EXECUTE FUNCTION nursing_handover_shift_stamp();
CREATE TRIGGER a_handover_shift_stamp BEFORE INSERT OR UPDATE ON nursing_ward_handovers FOR EACH ROW EXECUTE FUNCTION nursing_handover_shift_stamp();

-- An empty answer exists only on rows written before this file. WITHHELD, or any other word, satisfies no branch.
ALTER TABLE nursing_handovers
 ADD CONSTRAINT nursing_handovers_sender_shift_checked CHECK (sender_shift_check IS NULL
  OR (sender_shift_check = 'VERIFIED' AND sender_shift_id IS NOT NULL)
  OR (sender_shift_check IN ('NOT_ON_ROSTER','ROSTER_UNREADABLE','NOT_STATED') AND sender_shift_id IS NULL AND sender_unverified_allowed IS TRUE)),
 ADD CONSTRAINT nursing_handovers_decision_shift_checked CHECK (decision_shift_check IS NULL
  OR (decision_shift_check = 'VERIFIED' AND decision_shift_id IS NOT NULL)
  OR (decision_shift_check IN ('NOT_ON_ROSTER','ROSTER_UNREADABLE','NOT_STATED') AND decision_shift_id IS NULL
   AND (status = 'WITHDRAWN' OR decision_unverified_allowed IS TRUE)));
ALTER TABLE nursing_ward_handovers
 ADD CONSTRAINT nursing_ward_handovers_sender_shift_checked CHECK (sender_shift_check IS NULL
  OR (sender_shift_check = 'VERIFIED' AND sender_shift_id IS NOT NULL)
  OR (sender_shift_check IN ('NOT_ON_ROSTER','ROSTER_UNREADABLE','NOT_STATED') AND sender_shift_id IS NULL AND sender_unverified_allowed IS TRUE)),
 ADD CONSTRAINT nursing_ward_handovers_decision_shift_checked CHECK (decision_shift_check IS NULL
  OR (decision_shift_check = 'VERIFIED' AND decision_shift_id IS NOT NULL)
  OR (decision_shift_check IN ('NOT_ON_ROSTER','ROSTER_UNREADABLE','NOT_STATED') AND decision_shift_id IS NULL AND decision_unverified_allowed IS TRUE));
COMMIT;
