-- MEDICURIA V1211 - M08: the prescriber reads the patient's recorded allergies before signing a prescription, and what was read is kept.
-- A recorded allergy was not compared with the medicine and no warning appeared when it was coded. The hospital's medicine list has names but no
-- active ingredients, so an automatic comparison would miss allergies silently. Until ingredients are recorded, the person confirms having read them.
-- 1. New workflow rule prescription.allergies_read_before_signing (default ON). The catalogue below is V1152's plus this rule; the same key and
--    default are in org.medicuria.workflowrules.WorkflowRule (WorkflowRulesPgIntegrationTest fails when they differ).
-- 2. medication_allergy_readings: one append-only row per signed order version of a patient with a recorded allergy: the allergies in words as they
--    stood, whether the prescriber confirmed, and the rule in force, which the database itself reads. A signing without the confirmation is refused
--    by the CHECK while the rule is on, whatever the application sends.
-- Rollback while empty: DROP TABLE medication_allergy_readings; DROP FUNCTION medication_allergy_readings_guard(); restore the V1152 catalogue.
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
  ('prescription.allergies_read_before_signing', true) -- the prescriber confirms having read the recorded allergies before signing
$c$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;

CREATE TABLE medication_allergy_readings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 reading_id uuid NOT NULL,
 command_id uuid NOT NULL,
 order_id uuid NOT NULL,
 order_version integer NOT NULL CHECK (order_version >= 1),
 patient_id uuid NOT NULL,
 -- The allergies as the prescriber saw them: words, type, criticality, verification, and the allergy version each came from.
 allergies jsonb NOT NULL CHECK (jsonb_typeof(allergies) = 'array' AND jsonb_array_length(allergies) >= 1),
 confirmed boolean NOT NULL,
 -- Stamped by the trigger from the hospital setting, never by the application.
 confirmation_required boolean NOT NULL,
 read_by uuid NOT NULL,
 read_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 PRIMARY KEY (tenant_id, facility_id, reading_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CONSTRAINT medication_allergy_readings_confirmed CHECK (confirmed OR NOT confirmation_required)
);
CREATE INDEX medication_allergy_readings_order_idx ON medication_allergy_readings (tenant_id, order_id, order_version DESC);
CREATE INDEX medication_allergy_readings_patient_idx ON medication_allergy_readings (tenant_id, patient_id);
ALTER TABLE medication_allergy_readings ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_allergy_readings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_allergy_readings FROM PUBLIC;

CREATE FUNCTION medication_allergy_readings_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'allergy readings are append-only' USING ERRCODE = '23514'; END IF;
 NEW.confirmation_required := clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'prescription.allergies_read_before_signing');
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION medication_allergy_readings_guard() FROM PUBLIC;
CREATE TRIGGER medication_allergy_readings_guard BEFORE INSERT OR UPDATE OR DELETE ON medication_allergy_readings FOR EACH ROW EXECUTE FUNCTION medication_allergy_readings_guard();

-- Tables created after the cell write fence get its trigger at once (the production migrator repeats this after every run).
DO $fence$
BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM public.m39_attach_cell_write_fence(); END IF;
END $fence$;
COMMIT;
