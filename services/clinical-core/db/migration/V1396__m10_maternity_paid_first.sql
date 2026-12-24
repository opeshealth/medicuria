-- MEDICURIA V1396 - M10 maternity: planned antenatal visits and planned births may be paid first (owner decision, 23 December 2026: "Make them configurable").
-- Two hospital rules, both OFF: maternity.payment_before_visit and maternity.payment_before_planned_birth. Off, nothing changes: no row is written here and
-- the visit or birth is charged when it is recorded, as before.
--  * maternity_planned_care: a woman who has arrived for her antenatal visit, or whose birth is planned. Billing charges it from this row, so there is
--    something to pay before the care. The visit or birth recorded for it takes the same id, so billing, which keeps each service once by its id, never
--    charges it again. A cancelled row is read by billing as a cancelled service.
--  * the step that waits is WAITING -> STARTED. Its ground is stamped on the row and never changes. Recording what was found, or a birth, never waits.
-- Rollback: switch both rules off (one new version each) and leave the table: with the rules off nothing is written to it. The service before this one
-- keeps working on this schema. Grants and policies: R1396, apply straight after this file.
-- Apply R1396 straight after this file
BEGIN;
-- The catalogue is V1390's plus two rules. The migration stops if another rule would be lost or change its default.
CREATE TEMPORARY TABLE rules_before_v1396 ON COMMIT DROP AS SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue();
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
  ('imaging.report_second_reader', false)           -- M12: a second reader verifies the imaging report
$c$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
DO $same$
BEGIN
 IF EXISTS (SELECT rule_key, default_on FROM rules_before_v1396 EXCEPT SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue()) THEN
  RAISE EXCEPTION 'V1396 would drop or change a workflow rule';
 END IF;
END
$same$;

CREATE TABLE maternity_planned_care (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 plan_id uuid NOT NULL,                         -- also the id of the visit or birth recorded for it
 command_id uuid NOT NULL,
 kind text NOT NULL CHECK (kind IN ('ANTENATAL','BIRTH')),
 pregnancy_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 birth_mode text CHECK (birth_mode IN ('NORMAL','ASSISTED','CAESAREAN')), -- the planned way of birth: it is what the hospital prices
 planned_by uuid NOT NULL,
 planned_at timestamptz NOT NULL,
 state text NOT NULL DEFAULT 'WAITING' CHECK (state IN ('WAITING','STARTED','RECORDED','CANCELLED')),
 payment_basis text CHECK (payment_basis IN ('SETTLED','PAYS_LATER','BILLING_SILENT','OVERRIDE','NOT_ASKED')),
 payment_state text CHECK (payment_state ~ '^[A-Z][A-Z_]{1,39}$'),
 payment_reason text CHECK (length(btrim(payment_reason)) BETWEEN 3 AND 500),
 start_command_id uuid,
 started_by uuid,
 started_at timestamptz,
 end_command_id uuid,
 ended_by uuid,
 ended_at timestamptz,
 end_reason text CHECK (length(btrim(end_reason)) BETWEEN 3 AND 500),
 PRIMARY KEY (tenant_id, facility_id, plan_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, pregnancy_id) REFERENCES maternity_pregnancies(tenant_id, facility_id, pregnancy_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CONSTRAINT maternity_planned_care_mode CHECK ((kind = 'BIRTH') = (birth_mode IS NOT NULL)),
 CONSTRAINT maternity_planned_care_ground CHECK ((started_at IS NOT NULL) = (payment_basis IS NOT NULL) AND (started_at IS NOT NULL) = (started_by IS NOT NULL)
  AND (payment_basis IS DISTINCT FROM 'SETTLED' OR payment_state IS NOT NULL) AND (payment_basis IS NOT DISTINCT FROM 'OVERRIDE') = (payment_reason IS NOT NULL)),
 CONSTRAINT maternity_planned_care_end CHECK ((state IN ('RECORDED','CANCELLED')) = (ended_at IS NOT NULL) AND (ended_at IS NOT NULL) = (ended_by IS NOT NULL)
  AND (state = 'CANCELLED') = (end_reason IS NOT NULL) AND (state <> 'STARTED' OR started_at IS NOT NULL) AND (state <> 'WAITING' OR started_at IS NULL))
);
COMMENT ON TABLE maternity_planned_care IS 'An antenatal visit or a planned birth that is charged before it takes place, and the ground on which it was started (V1396).';
-- One open plan of each kind for a pregnancy: a second press charges nothing.
CREATE UNIQUE INDEX maternity_planned_care_one_open ON maternity_planned_care (tenant_id, facility_id, pregnancy_id, kind) WHERE state IN ('WAITING','STARTED');
CREATE INDEX maternity_planned_care_pregnancy ON maternity_planned_care (tenant_id, facility_id, pregnancy_id);
CREATE INDEX maternity_planned_care_planned ON maternity_planned_care (tenant_id, facility_id, planned_at, plan_id);
CREATE INDEX maternity_planned_care_patient ON maternity_planned_care (tenant_id, patient_id);
ALTER TABLE maternity_planned_care ENABLE ROW LEVEL SECURITY;
ALTER TABLE maternity_planned_care FORCE ROW LEVEL SECURITY;
REVOKE ALL ON maternity_planned_care FROM PUBLIC;

CREATE FUNCTION maternity_planned_care_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE asked boolean;
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'planned maternity care is never deleted' USING ERRCODE = '23514'; END IF;
 asked := clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, CASE NEW.kind WHEN 'BIRTH' THEN 'maternity.payment_before_planned_birth' ELSE 'maternity.payment_before_visit' END);
 IF TG_OP = 'INSERT' THEN
  -- Off means off: nothing is charged before the care unless the hospital asked for it.
  IF NOT asked THEN RAISE EXCEPTION 'payment before maternity care is switched off (facility setting)' USING ERRCODE = '23514'; END IF;
  IF NEW.state <> 'WAITING' THEN RAISE EXCEPTION 'planned maternity care starts as waiting' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 IF ROW(NEW.tenant_id, NEW.facility_id, NEW.plan_id, NEW.command_id, NEW.kind, NEW.pregnancy_id, NEW.patient_id, NEW.birth_mode, NEW.planned_by, NEW.planned_at)
    IS DISTINCT FROM ROW(OLD.tenant_id, OLD.facility_id, OLD.plan_id, OLD.command_id, OLD.kind, OLD.pregnancy_id, OLD.patient_id, OLD.birth_mode, OLD.planned_by, OLD.planned_at)
    OR NOT (OLD.state = 'WAITING' AND NEW.state IN ('STARTED','RECORDED','CANCELLED') OR OLD.state = 'STARTED' AND NEW.state IN ('RECORDED','CANCELLED')) THEN
  RAISE EXCEPTION 'planned maternity care: this change is not possible' USING ERRCODE = '23514';
 END IF;
 IF NEW.state = 'STARTED' THEN
  -- The table asks for a ground; "not asked" is one only while the hospital does not ask.
  IF NEW.payment_basis IS NOT DISTINCT FROM 'NOT_ASKED' AND asked THEN
   RAISE EXCEPTION 'payment before maternity care: ask billing first (facility setting)' USING ERRCODE = '23514';
  END IF;
 ELSIF ROW(NEW.payment_basis, NEW.payment_state, NEW.payment_reason, NEW.start_command_id, NEW.started_by, NEW.started_at)
    IS DISTINCT FROM ROW(OLD.payment_basis, OLD.payment_state, OLD.payment_reason, OLD.start_command_id, OLD.started_by, OLD.started_at) THEN
  RAISE EXCEPTION 'the payment ground of planned maternity care is never changed' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION maternity_planned_care_guard() FROM PUBLIC;
CREATE TRIGGER maternity_planned_care_guard BEFORE INSERT OR UPDATE OR DELETE ON maternity_planned_care FOR EACH ROW EXECUTE FUNCTION maternity_planned_care_guard();

-- The new table is covered by the M39 cell write fence (V145), same idempotent attach call as V1249.
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
