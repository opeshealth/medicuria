-- MEDICURIA V1217 - M08: a prescriber is told when the patient's allergies were never assessed, and confirms it with one tick.
-- V1211 asked only when an allergy was recorded, so a patient nobody had asked looked the same as a patient without allergies.
-- The same hospital setting decides (prescription.allergies_read_before_signing, default ON).
-- 1. medication_allergy_status: the one answer the service and the row guard both read, so they cannot disagree.
-- 2. medication_allergy_readings also keeps a signing with an empty list, unless "no known allergies" was recorded. The database stamps the
--    status itself; V1211's CHECK (confirmed OR NOT confirmation_required) then refuses a signing without the tick while the setting is on.
-- 3. Safety information that is missing or cannot be known no longer blocks care (owner, 22 December 2026: the doctor has the final say on treatment).
--    New rule prescription.unknown_inputs_doctor_may_proceed, default ON (catalogue = V1216's plus this rule). The rules still run and warn; the same
--    prescriber names what is missing, and medication_safety_assessments keeps it: who (recorded_by), when (recorded_at), what
--    (accepted_unknown_inputs), append-only. V061 refused every signing with a missing input; it now also reads this answer and the stamped rule.
--    A rule that found a known conflict is not touched, nor are controlled-drug rules.
-- Rollback of 3: switch the rule off (one new version); rows already written keep their stamp.
-- Rollback while no row has an empty list: restore the V1211 guard and the CHECK on allergies, drop the column, then the function.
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
  ('prescription.unknown_inputs_doctor_may_proceed', true), -- safety information is missing: the same prescriber may go on by naming it (V1217)
  -- M04 admission (V1216)
  ('admission.consent_required', false)             -- a bed is given only once the patient's consent to admission is recorded
$c$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;

CREATE FUNCTION medication_allergy_status(p_tenant uuid, p_patient uuid) RETURNS text LANGUAGE sql STABLE AS $f$
 SELECT COALESCE((SELECT s.assessment_state FROM allergy_list_state s WHERE s.tenant_id = p_tenant AND s.patient_id = p_patient), 'NOT_ASSESSED')
$f$;
REVOKE ALL ON FUNCTION medication_allergy_status(uuid, uuid) FROM PUBLIC;

-- NULL on the rows written before this migration: they all have a recorded allergy.
ALTER TABLE medication_allergy_readings ADD COLUMN allergy_status text
 CHECK (allergy_status IS NULL OR allergy_status IN ('NOT_ASSESSED','UNKNOWN','NO_KNOWN_ALLERGIES','HAS_ALLERGIES'));
ALTER TABLE medication_allergy_readings DROP CONSTRAINT medication_allergy_readings_allergies_check;
ALTER TABLE medication_allergy_readings ADD CONSTRAINT medication_allergy_readings_allergies_check CHECK (
 jsonb_typeof(allergies) = 'array'
 AND (jsonb_array_length(allergies) >= 1 OR (allergy_status IS NOT NULL AND allergy_status <> 'NO_KNOWN_ALLERGIES')));

CREATE OR REPLACE FUNCTION medication_allergy_readings_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'allergy readings are append-only' USING ERRCODE = '23514'; END IF;
 NEW.confirmation_required := clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'prescription.allergies_read_before_signing');
 NEW.allergy_status := medication_allergy_status(NEW.tenant_id, NEW.patient_id);
 RETURN NEW;
END
$guard$;

ALTER TABLE medication_safety_assessments ADD COLUMN accepted_unknown_inputs text[] NOT NULL DEFAULT '{}';
-- Stamped by the trigger from the hospital rule; NULL when nothing was missing.
ALTER TABLE medication_safety_assessments ADD COLUMN unknown_inputs_allowed boolean;
-- What an override reason answered (findings, the facts that produced them, the allergy list), as a fingerprint. NULL on older rows: they are asked again.
ALTER TABLE medication_safety_assessments ADD COLUMN override_basis text CHECK (override_basis IS NULL OR (override_basis ~ '^[0-9a-f]{64}$' AND outcome = 'OVERRIDDEN'));
-- The V061 check has a generated name: find it by what it says, and stop if it is not there exactly once.
DO $d$
DECLARE names text[];
BEGIN
 SELECT array_agg(conname::text) INTO names FROM pg_constraint WHERE conrelid = 'medication_safety_assessments'::regclass AND contype = 'c'
  AND pg_get_constraintdef(oid) LIKE '%snapshot_complete%' AND pg_get_constraintdef(oid) LIKE '%OVERRIDDEN%';
 IF names IS NULL OR cardinality(names) <> 1 THEN RAISE EXCEPTION 'expected one completeness check on medication_safety_assessments, found %', names; END IF;
 EXECUTE format('ALTER TABLE medication_safety_assessments DROP CONSTRAINT %I', names[1]);
END
$d$;
ALTER TABLE medication_safety_assessments ADD CONSTRAINT medication_safety_assessments_complete_or_accepted CHECK (
 outcome NOT IN ('PASS','OVERRIDDEN') OR snapshot_complete
 OR (unknown_inputs_allowed IS TRUE AND missing_input_ids <@ accepted_unknown_inputs AND stale_input_ids <@ accepted_unknown_inputs));
ALTER TABLE medication_safety_assessments ADD CONSTRAINT medication_safety_assessments_accepted_when_signing CHECK (
 cardinality(accepted_unknown_inputs) = 0 OR (kind IN ('AUTHORIZE','REASSESS') AND unknown_inputs_allowed IS TRUE));

CREATE FUNCTION medication_unknown_inputs_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 NEW.unknown_inputs_allowed := CASE WHEN cardinality(NEW.accepted_unknown_inputs) = 0 THEN NULL
  ELSE clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'prescription.unknown_inputs_doctor_may_proceed') END;
 -- A later reassessment only repeats what the prescriber named at the latest signing; it never adds to it.
 IF NEW.kind = 'REASSESS' AND cardinality(NEW.accepted_unknown_inputs) > 0 AND NOT COALESCE((
   SELECT NEW.accepted_unknown_inputs <@ a.accepted_unknown_inputs FROM medication_safety_assessments a
    WHERE a.tenant_id = NEW.tenant_id AND a.order_id = NEW.order_id AND a.kind = 'AUTHORIZE' ORDER BY a.order_version DESC LIMIT 1), false) THEN
  RAISE EXCEPTION 'only the prescriber names what is missing, when signing' USING ERRCODE = '23514';
 END IF;
 -- A reassessment repeats the reason given at the latest signing, only for the same findings on the same facts. It never gives a new one.
 IF NEW.kind = 'REASSESS' AND NEW.outcome = 'OVERRIDDEN' AND NOT COALESCE((
   SELECT a.outcome = 'OVERRIDDEN' AND a.override_basis = NEW.override_basis AND a.override_reason_code = NEW.override_reason_code AND a.findings = NEW.findings
     FROM medication_safety_assessments a WHERE a.tenant_id = NEW.tenant_id AND a.order_id = NEW.order_id AND a.kind = 'AUTHORIZE' ORDER BY a.order_version DESC LIMIT 1), false) THEN
  RAISE EXCEPTION 'a new finding needs a new answer from the prescriber' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION medication_unknown_inputs_guard() FROM PUBLIC;
CREATE TRIGGER medication_unknown_inputs_guard BEFORE INSERT ON medication_safety_assessments FOR EACH ROW EXECUTE FUNCTION medication_unknown_inputs_guard();
COMMIT;
