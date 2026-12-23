-- MEDICURIA V1455 - M10: a nursing task without a published shift is the hospital's choice (rule nursing.task_without_verified_shift, ON by default).
-- V082 and V1209 asked for a published shift on every assignment and every outcome of a patient's or a ward's task, so an empty roster stopped the
-- work. As for a handover (V1385), the row now says what the roster answered: VERIFIED, NOT_ON_ROSTER, ROSTER_UNREADABLE, or NOT_STATED (written by
-- the database for a service that does not say). Without a shift the row stands only when the rule in force allows it; the database stamps that rule.
-- WITHHELD (HR has stopped the person) is never accepted. A task moved by an accepted handover follows the rule of the handover.
-- Unchanged: a different person verifies the outcome (V082), only the assignee records it, department tasks need no shift (V1209).
-- No row is changed; a task written before this file keeps an empty answer and its shift. Grants: R1455. Undo: U1455.
-- Apply with R1455 before the clinical service of the same release. The earlier service keeps working.
BEGIN;
-- The catalogue is V1453's plus one rule. The migration stops if another rule would be lost or change its default.
CREATE TEMPORARY TABLE rules_before_v1455 ON COMMIT DROP AS SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue();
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
  ('nursing.task_without_verified_shift', true),    -- a task is given, taken and finished when no published shift covers the nurse; off: a published shift is needed (V1455)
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
DO $same$
BEGIN
 IF EXISTS (SELECT rule_key, default_on FROM rules_before_v1455 EXCEPT SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue()) THEN
  RAISE EXCEPTION 'V1455 would drop or change a workflow rule';
 END IF;
END
$same$;

ALTER TABLE nursing_tasks
 ADD COLUMN assignment_shift_check text, ADD COLUMN assignment_unverified_allowed boolean,
 ADD COLUMN outcome_shift_check text, ADD COLUMN outcome_unverified_allowed boolean;

-- Stamps the rule at each new assignment and at the outcome; a stamp does not change while the assignment or the outcome stays.
CREATE FUNCTION nursing_task_shift_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
DECLARE newly_assigned boolean; newly_recorded boolean; by_handover boolean := false;
BEGIN
 IF TG_OP = 'INSERT' THEN
  newly_assigned := true; newly_recorded := true;
 ELSE
  newly_assigned := ROW(NEW.assigned_to, NEW.assigned_by, NEW.assigned_at, NEW.assignment_shift_id) IS DISTINCT FROM ROW(OLD.assigned_to, OLD.assigned_by, OLD.assigned_at, OLD.assignment_shift_id);
  newly_recorded := ROW(NEW.outcome_by, NEW.outcome_at, NEW.outcome_shift_id) IS DISTINCT FROM ROW(OLD.outcome_by, OLD.outcome_at, OLD.outcome_shift_id);
  by_handover := NEW.handover_id IS NOT NULL AND NEW.handover_id IS DISTINCT FROM OLD.handover_id;
 END IF;
 IF NEW.assigned_to IS NULL OR NEW.department_id IS NOT NULL THEN
  NEW.assignment_shift_check := NULL; NEW.assignment_unverified_allowed := NULL;
 ELSIF newly_assigned THEN
  NEW.assignment_shift_check := CASE WHEN NEW.assignment_shift_check = 'WITHHELD' THEN 'WITHHELD' WHEN NEW.assignment_shift_id IS NOT NULL THEN 'VERIFIED'
   WHEN NEW.assignment_shift_check IN ('NOT_ON_ROSTER','ROSTER_UNREADABLE') THEN NEW.assignment_shift_check ELSE 'NOT_STATED' END;
  NEW.assignment_unverified_allowed := clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id,
   CASE WHEN by_handover THEN 'nursing.handover_without_verified_shift' ELSE 'nursing.task_without_verified_shift' END);
 ELSE
  NEW.assignment_shift_check := OLD.assignment_shift_check; NEW.assignment_unverified_allowed := OLD.assignment_unverified_allowed;
 END IF;
 IF NEW.outcome_by IS NULL OR NEW.department_id IS NOT NULL THEN
  NEW.outcome_shift_check := NULL; NEW.outcome_unverified_allowed := NULL;
 ELSIF newly_recorded THEN
  NEW.outcome_shift_check := CASE WHEN NEW.outcome_shift_check = 'WITHHELD' THEN 'WITHHELD' WHEN NEW.outcome_shift_id IS NOT NULL THEN 'VERIFIED'
   WHEN NEW.outcome_shift_check IN ('NOT_ON_ROSTER','ROSTER_UNREADABLE') THEN NEW.outcome_shift_check ELSE 'NOT_STATED' END;
  NEW.outcome_unverified_allowed := clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'nursing.task_without_verified_shift');
 ELSE
  NEW.outcome_shift_check := OLD.outcome_shift_check; NEW.outcome_unverified_allowed := OLD.outcome_unverified_allowed;
 END IF;
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION nursing_task_shift_stamp() FROM PUBLIC;
CREATE TRIGGER a_task_shift_stamp BEFORE INSERT OR UPDATE ON nursing_tasks FOR EACH ROW EXECUTE FUNCTION nursing_task_shift_stamp();

-- An empty answer exists on department tasks and on rows written before this file. WITHHELD, or any other word, satisfies no branch.
ALTER TABLE nursing_tasks
 ADD CONSTRAINT nursing_tasks_assignment_shift_checked CHECK (assignment_shift_check IS NULL
  OR (assignment_shift_check = 'VERIFIED' AND assignment_shift_id IS NOT NULL)
  OR (assignment_shift_check IN ('NOT_ON_ROSTER','ROSTER_UNREADABLE','NOT_STATED') AND assignment_shift_id IS NULL AND assignment_unverified_allowed IS TRUE)),
 ADD CONSTRAINT nursing_tasks_outcome_shift_checked CHECK (outcome_shift_check IS NULL
  OR (outcome_shift_check = 'VERIFIED' AND outcome_shift_id IS NOT NULL)
  OR (outcome_shift_check IN ('NOT_ON_ROSTER','ROSTER_UNREADABLE','NOT_STATED') AND outcome_shift_id IS NULL AND outcome_unverified_allowed IS TRUE));
-- The two V1209 checks, with the hospital's choice as a third way.
ALTER TABLE nursing_tasks DROP CONSTRAINT nursing_tasks_assignment_check, DROP CONSTRAINT nursing_tasks_outcome_check;
ALTER TABLE nursing_tasks ADD CONSTRAINT nursing_tasks_assignment_check CHECK (
 assigned_to IS NULL OR (assigned_by IS NOT NULL AND assigned_at IS NOT NULL
  AND (assignment_shift_id IS NOT NULL OR department_id IS NOT NULL OR assignment_unverified_allowed IS TRUE)));
ALTER TABLE nursing_tasks ADD CONSTRAINT nursing_tasks_outcome_check CHECK (
 (status IN ('PERFORMED','REVIEWED','NOT_DONE')) = (outcome_by IS NOT NULL AND outcome_at IS NOT NULL
  AND (outcome_shift_id IS NOT NULL OR department_id IS NOT NULL OR outcome_unverified_allowed IS TRUE)));
COMMIT;
