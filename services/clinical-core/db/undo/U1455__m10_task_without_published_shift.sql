-- MEDICURIA U1455 - takes V1455 and R1455 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It stops when the hospital decided about the rule, or when a task was assigned or finished without a published shift: the earlier checks refuse such a row.
-- The migrator's list (medicuria_migrator.applied) still names V1455 and R1455 afterwards: remove those two lines by hand, or it will not apply them again.
BEGIN;
LOCK TABLE clinical_workflow_rules, nursing_tasks IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM clinical_workflow_rules WHERE rule_key = 'nursing.task_without_verified_shift')
    OR EXISTS (SELECT 1 FROM nursing_tasks WHERE department_id IS NULL AND ((assigned_to IS NOT NULL AND assignment_shift_id IS NULL) OR (outcome_by IS NOT NULL AND outcome_shift_id IS NULL))) THEN
  RAISE EXCEPTION 'nursing tasks without a published shift exist, or the hospital decided about them: keep V1455';
 END IF;
END $u$;
DROP TRIGGER a_task_shift_stamp ON nursing_tasks;
DROP FUNCTION nursing_task_shift_stamp();
ALTER TABLE nursing_tasks DROP CONSTRAINT nursing_tasks_assignment_shift_checked, DROP CONSTRAINT nursing_tasks_outcome_shift_checked,
 DROP CONSTRAINT nursing_tasks_assignment_check, DROP CONSTRAINT nursing_tasks_outcome_check;
ALTER TABLE nursing_tasks DROP COLUMN assignment_shift_check, DROP COLUMN assignment_unverified_allowed, DROP COLUMN outcome_shift_check, DROP COLUMN outcome_unverified_allowed;
ALTER TABLE nursing_tasks ADD CONSTRAINT nursing_tasks_assignment_check CHECK (
 assigned_to IS NULL OR (assigned_by IS NOT NULL AND assigned_at IS NOT NULL AND (assignment_shift_id IS NOT NULL OR department_id IS NOT NULL)));
ALTER TABLE nursing_tasks ADD CONSTRAINT nursing_tasks_outcome_check CHECK (
 (status IN ('PERFORMED','REVIEWED','NOT_DONE')) = (outcome_by IS NOT NULL AND outcome_at IS NOT NULL AND (outcome_shift_id IS NOT NULL OR department_id IS NOT NULL)));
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
  -- A critical laboratory value (V1445); the doctor who asked for the test is always told
  ('lab.critical_tells_responsible_doctor', true),  -- the doctor now responsible for the visit, and a colleague who follows the result, are told too
  ('lab.critical_tells_ward_nurses', true),         -- the nurses on duty for the patient's bed are told too
  -- Payment before maternity care (V1396), off until a hospital switches it on
  ('maternity.payment_before_visit', false),        -- a planned antenatal visit starts only once it is paid; recording a visit is never refused
  ('maternity.payment_before_planned_birth', false),-- a woman is received for a planned birth only once it is paid; a labour or a birth under way never waits
  -- M10 nursing handover (V1385)
  ('nursing.handover_without_verified_shift', true), -- a handover goes on when no published shift covers the nurse, and says so; off: a published shift is needed
  -- M09 giving medicines (V1390)
  ('medication.manual_dose_second_person', true),   -- a second person confirms a dose given without scanning; a controlled medicine always needs a witness, whatever this says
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
  ('imaging.report_second_reader', false),          -- M12: a second reader verifies the imaging report
  -- Who may open a patient's record (V1453): closed until an administrator, never the director, opens it
  ('note.director_reads', false)                    -- M05: the hospital director reads signed notes; reading only, never a confidential one, each opening in the audit log
$c$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
COMMIT;
