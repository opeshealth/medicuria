-- MEDICURIA V1222 - M04: a new ward no longer leaves everybody without the right to place a patient in it (training audit, 22 December 2026, row 5).
-- Until now a placement needed a person's own grant for that ward (V040), and a new ward has none. The hospital rule admission.ward_grant_required says
-- whether that grant is needed. OFF by default: whoever holds the right bed:assign (checked by the service, as before) places and moves patients in every
-- ward of their own facility. ON: the grant is needed, as before.
-- Kept whatever the rule says: nobody grants to themselves (V040); a grant that was REVOKED for that ward still refuses, until somebody grants it again;
-- row level security, the approved admission, the proposed bed, one patient per bed, the outbox events and the author of each placement.
-- The database reads the same rule as the service and STAMPS it on the row: the application cannot choose the stamp. NULL = placed before V1222.
-- Rollback: switch the rule on (one new version). Grants: R1222.
BEGIN;
-- The catalogue is V1220's plus the new rule. The migration stops if a rule that existed before it would be lost or change its default.
CREATE TEMPORARY TABLE rules_before_v1222 ON COMMIT DROP AS SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue();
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
  -- M08 prescribing (V1211, V1217)
  ('prescription.allergies_read_before_signing', true), -- the prescriber confirms having read the recorded allergies before signing
  ('prescription.unknown_inputs_doctor_may_proceed', true), -- safety information is missing: the same prescriber may go on by naming what is missing
  -- M04 admission (V1216, V1222)
  ('admission.consent_required', false),            -- a bed is given only once the patient's consent to admission is recorded
  ('admission.ward_grant_required', false),         -- a patient is placed only by a person named for that ward; off: by any holder of bed:assign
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
 IF EXISTS (SELECT rule_key, default_on FROM rules_before_v1222 EXCEPT SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue()) THEN
  RAISE EXCEPTION 'V1222 would drop or change a workflow rule';
 END IF;
END
$same$;

-- May this person place (ADMIT) or move (TRANSFER) a patient into this ward? The right bed:assign itself is checked by the service: it lives in the
-- identity database. Runs with the caller's rights, so row level security applies.
CREATE FUNCTION ward_placement_allowed(t uuid, f uuid, ward uuid, person uuid, wanted text, at timestamptz) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
 SELECT EXISTS (SELECT 1 FROM ward_staff_grants g WHERE g.tenant_id = t AND g.facility_id = f AND g.ward_id = ward AND g.staff_id = person
   AND g.privilege = wanted AND g.revoked_at IS NULL AND (g.valid_until IS NULL OR g.valid_until > at))
  OR (NOT clinical_workflow_rule_on(t, f, 'admission.ward_grant_required')
   AND NOT EXISTS (SELECT 1 FROM ward_staff_grants g WHERE g.tenant_id = t AND g.facility_id = f AND g.ward_id = ward AND g.staff_id = person
    AND g.privilege = wanted AND g.revoked_at IS NOT NULL))
$$;
REVOKE ALL ON FUNCTION ward_placement_allowed(uuid,uuid,uuid,uuid,text,timestamptz) FROM PUBLIC;

ALTER TABLE bed_assignments ADD COLUMN ward_grant_required boolean;
COMMENT ON COLUMN bed_assignments.ward_grant_required IS 'admission.ward_grant_required when the patient was placed, stamped by the database (V1222); NULL = placed before V1222';
-- The row does not say whether it is a first placement or a move, so either right is enough here; the service asks for the exact one.
CREATE FUNCTION bed_assignments_ward_right() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE w uuid;
BEGIN
 IF TG_OP = 'UPDATE' THEN NEW.ward_grant_required := OLD.ward_grant_required; RETURN NEW; END IF;
 SELECT b.ward_id INTO w FROM ward_beds b WHERE b.tenant_id = NEW.tenant_id AND b.facility_id = NEW.facility_id AND b.bed_id = NEW.bed_id;
 NEW.ward_grant_required := clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'admission.ward_grant_required');
 IF NOT ward_placement_allowed(NEW.tenant_id, NEW.facility_id, w, NEW.assigned_by, 'ADMIT', NEW.assigned_at)
    AND NOT ward_placement_allowed(NEW.tenant_id, NEW.facility_id, w, NEW.assigned_by, 'TRANSFER', NEW.assigned_at) THEN
  RAISE EXCEPTION 'this person may not place a patient in this ward' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION bed_assignments_ward_right() FROM PUBLIC;
CREATE TRIGGER bed_assignments_ward_right BEFORE INSERT OR UPDATE ON bed_assignments FOR EACH ROW EXECUTE FUNCTION bed_assignments_ward_right();
COMMIT;
