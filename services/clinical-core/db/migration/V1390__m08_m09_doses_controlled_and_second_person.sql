-- MEDICURIA V1390 - M08 and M09: doses on the ward (repairs of 23 December 2026). Additive: no row is changed.
-- 1. A dose that is too late. The first dose of an urgent or once-only order that passed its time limit can no longer be recorded. The prescriber may give
--    ONE new time: medication_order_dose_replacements closes the missed dose and names the new one, in one transaction. No limit is changed. A closed
--    dose takes no check and no record; a recorded dose is never replaced.
--    "No record" does not say "not given": the prescriber confirms that the dose was not given, and gives a reason when the new time comes nearer to the next
--    dose. Both stay on the row. A dose given in time and typed in later is checked at the time it was given (medication_dose_checks.given_at).
--    A dose that was REALLY given after the limit is a fact and gets its record: given_late on the check and on the record, with the real time and a reason.
--    It then counts as given: no new time replaces it, and the prescriber sees it.
-- 2. A new allergy at a reassessment. When the medicine matches an allergy recorded after the signing, the reassessment keeps the match and the
--    prescriber's reason, and clears the order only with that reason (the rule of V1357 at signing).
-- 3. Controlled medicines. An order version keeps the formulary's restriction CONTROLLED. medication_controlled_names() also recognises them by name, so
--    orders signed before this file and entries without the mark are covered. Such a dose never gets a check or a record without a witness. NEVER a setting.
--    Basis of the list: medicines under the Single Convention on Narcotic Drugs (1961) and the strictly controlled ones of the Convention on Psychotropic
--    Substances (1971), by international name stem and common brand names, English and French, codeine combinations included. For review by the hospital's pharmacist; a
--    change is a new migration. Benzodiazepines, phenobarbital, ketamine and tramadol are not on it: a hospital that wants a witness for them marks the entry.
-- 4. The rule medication.manual_dose_second_person, ON by default as before: a second person confirms a dose given without scanning. The database stamps the
--    rule on the check and copies it to the dose record; the guards of V161 read the stamp.
-- 5. A witness who types a PIN beside the nurse may work by their approved job, as the nurse may (authority.workByJobAllowed, V1214), when the sign-in service
--    states that job in the PIN proof. A withdrawn, expired or rejected register entry still refuses, the witness is never the nurse, and every use is listed.
-- The guards read the new tables and functions, so the two files belong together:
-- Apply R1390 straight after this file
-- Rollback: switch the rule or the job setting; the new columns and tables may stay.
BEGIN;
-- ---------------------------------------------------------------- 1. one new time for a missed first dose
CREATE FUNCTION medication_dose_is_late(t uuid, due timestamptz, moment timestamptz) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $late$
 -- The time limit of the active administration policy; without a policy no dose can be given and nothing is said to be late.
 SELECT COALESCE((SELECT moment > due + make_interval(secs => (p.payload ->> 'lateToleranceSeconds')::double precision)
  FROM medication_admin_policy p WHERE p.tenant_id = t AND p.status = 'ACTIVE' LIMIT 1), false)
$late$;
REVOKE ALL ON FUNCTION medication_dose_is_late(uuid,timestamptz,timestamptz) FROM PUBLIC;

CREATE TABLE medication_order_dose_replacements (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 missed_dose_id uuid NOT NULL,
 new_dose_id uuid NOT NULL,
 order_id uuid NOT NULL,
 command_id uuid NOT NULL,
 replaced_by uuid NOT NULL,
 replaced_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 not_given_confirmed boolean NOT NULL CHECK (not_given_confirmed),   -- the prescriber says that the missed dose was not given
 next_due_at timestamptz,                                             -- the dose that follows the new one; NULL when there is none
 gap_reason text CHECK (length(btrim(gap_reason)) BETWEEN 2 AND 300),
 CHECK ((next_due_at IS NULL) = (gap_reason IS NULL)),                -- a shorter gap is the prescriber's decision, with a reason
 PRIMARY KEY (tenant_id, missed_dose_id),
 UNIQUE (tenant_id, new_dose_id),
 UNIQUE (tenant_id, order_id),   -- one new time for each order
 CHECK (missed_dose_id <> new_dose_id),
 FOREIGN KEY (tenant_id, missed_dose_id) REFERENCES medication_order_doses(tenant_id, dose_id),
 FOREIGN KEY (tenant_id, new_dose_id) REFERENCES medication_order_doses(tenant_id, dose_id),
 FOREIGN KEY (tenant_id, facility_id, order_id) REFERENCES medication_orders(tenant_id, facility_id, order_id)
);
COMMENT ON TABLE medication_order_dose_replacements IS 'A first dose that was too late to give and the one new time the prescriber gave for it (V1390). Append-only';
CREATE INDEX medication_order_dose_replacements_order ON medication_order_dose_replacements (tenant_id, facility_id, order_id);
ALTER TABLE medication_dose_checks ADD COLUMN given_at timestamptz;
ALTER TABLE medication_dose_checks ADD CONSTRAINT medication_dose_checks_given_at_check CHECK (given_at <= checked_at);
COMMENT ON COLUMN medication_dose_checks.given_at IS 'The time of giving that the nurse stated and the check judged; NULL when the check was made for a dose about to be given (V1390)';
-- The right time was not kept, and the row says so; it never passes for a dose given in time. NULL: nothing was said about lateness (rows before this file, and
-- those of the clinical service before it, which does not know the column); it reads as not late, and such a row must have kept the right time.
ALTER TABLE medication_dose_checks ADD COLUMN given_late boolean;
ALTER TABLE medication_dose_checks DROP CONSTRAINT medication_dose_checks_right_time_check;
ALTER TABLE medication_dose_checks ADD CONSTRAINT medication_dose_checks_right_time_check CHECK (right_time = (given_late IS NOT TRUE));
ALTER TABLE medication_dose_checks ADD CONSTRAINT medication_dose_checks_given_late_check CHECK (given_late IS NOT TRUE OR given_at IS NOT NULL);
ALTER TABLE medication_dose_records ADD COLUMN given_late boolean;
ALTER TABLE medication_dose_records ADD CONSTRAINT medication_dose_records_given_late_check CHECK (given_late IS NOT TRUE OR (outcome = 'ADMINISTERED' AND late_reason_code IS NOT NULL));
COMMENT ON COLUMN medication_dose_records.given_late IS 'The dose was given after the late limit of the administration policy; occurred_at is the real time and late_reason_code says why (V1390)';
CREATE FUNCTION medication_dose_records_given_late_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NEW.given_late IS TRUE AND NEW.entry_mode <> 'DOWNTIME' AND NOT EXISTS (SELECT 1 FROM medication_dose_checks k WHERE k.tenant_id = NEW.tenant_id
   AND k.facility_id = NEW.facility_id AND k.check_id = NEW.check_id AND k.dose_id = NEW.dose_id AND k.given_late AND k.given_at = NEW.occurred_at) THEN
  RAISE EXCEPTION 'a dose given late is recorded with the time that was stated and checked' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION medication_dose_records_given_late_guard() FROM PUBLIC;
CREATE TRIGGER medication_dose_records_given_late_guard BEFORE INSERT ON medication_dose_records FOR EACH ROW EXECUTE FUNCTION medication_dose_records_given_late_guard();
-- For reading: the time a dose was given, as corrected, and whether that was after the limit. NULL and false for a dose without a record of giving or entered in error.
CREATE FUNCTION medication_dose_given_at(t uuid, dose uuid) RETURNS timestamptz LANGUAGE sql STABLE SET search_path = public, pg_temp AS $given$
 SELECT COALESCE((SELECT k.occurred_at FROM medication_dose_corrections k WHERE k.tenant_id = r.tenant_id AND k.dose_id = r.dose_id AND k.occurred_at IS NOT NULL
   ORDER BY k.correction_seq DESC LIMIT 1), r.occurred_at)
  FROM medication_dose_records r WHERE r.tenant_id = t AND r.dose_id = dose AND r.outcome = 'ADMINISTERED'
   AND NOT EXISTS (SELECT 1 FROM medication_dose_corrections e WHERE e.tenant_id = r.tenant_id AND e.dose_id = r.dose_id AND e.kind = 'ENTERED_IN_ERROR')
$given$;
CREATE FUNCTION medication_dose_given_late(t uuid, dose uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $given$
 SELECT COALESCE((SELECT COALESCE(
   (SELECT medication_dose_is_late(t, d.scheduled_at, medication_dose_given_at(t, dose)) FROM medication_order_doses d WHERE d.tenant_id = t AND d.dose_id = dose
     AND medication_dose_given_at(t, dose) <> r.occurred_at),   -- the time was corrected afterwards
   r.given_late) FROM medication_dose_records r WHERE r.tenant_id = t AND r.dose_id = dose AND medication_dose_given_at(t, dose) IS NOT NULL), false)
$given$;
-- For the prescriber's list: the time of the last dose given of an order, only when it was given late.
CREATE FUNCTION medication_order_given_late_at(t uuid, ordered uuid) RETURNS timestamptz LANGUAGE sql STABLE SET search_path = public, pg_temp AS $given$
 SELECT CASE WHEN medication_dose_given_late(t, last.dose_id) THEN last.at END
  FROM (SELECT d.dose_id, medication_dose_given_at(t, d.dose_id) AS at FROM medication_order_doses d WHERE d.tenant_id = t AND d.order_id = ordered) last
  WHERE last.at IS NOT NULL ORDER BY last.at DESC LIMIT 1
$given$;
REVOKE ALL ON FUNCTION medication_dose_given_at(uuid,uuid), medication_dose_given_late(uuid,uuid), medication_order_given_late_at(uuid,uuid) FROM PUBLIC;
ALTER TABLE medication_order_dose_replacements ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_order_dose_replacements FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_order_dose_replacements FROM PUBLIC;
CREATE TRIGGER medication_order_dose_replacements_append_only BEFORE UPDATE OR DELETE ON medication_order_dose_replacements FOR EACH ROW EXECUTE FUNCTION medication_append_only();

CREATE FUNCTION medication_order_dose_replacements_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE missed medication_order_doses%ROWTYPE; fresh medication_order_doses%ROWTYPE;
BEGIN
 SELECT * INTO missed FROM medication_order_doses d WHERE d.tenant_id = NEW.tenant_id AND d.facility_id = NEW.facility_id AND d.order_id = NEW.order_id AND d.dose_id = NEW.missed_dose_id;
 SELECT * INTO fresh FROM medication_order_doses d WHERE d.tenant_id = NEW.tenant_id AND d.facility_id = NEW.facility_id AND d.order_id = NEW.order_id AND d.dose_id = NEW.new_dose_id;
 IF missed.dose_id IS NULL OR fresh.dose_id IS NULL OR fresh.scheduled_at <= missed.scheduled_at THEN
  RAISE EXCEPTION 'a new time belongs to a later dose of the same order' USING ERRCODE = '23514';
 END IF;
 IF NOT medication_dose_is_late(NEW.tenant_id, missed.scheduled_at, NEW.replaced_at) THEN
  RAISE EXCEPTION 'only a dose past its time limit gets a new time' USING ERRCODE = '23514';
 END IF;
 IF EXISTS (SELECT 1 FROM medication_order_doses e WHERE e.tenant_id = NEW.tenant_id AND e.order_id = NEW.order_id
   AND e.scheduled_at < fresh.scheduled_at AND e.dose_id <> missed.dose_id) THEN
  RAISE EXCEPTION 'only the first dose gets a new time, before the next dose' USING ERRCODE = '23514';
 END IF;
 IF NEW.next_due_at IS DISTINCT FROM (SELECT min(n.scheduled_at) FROM medication_order_doses n WHERE n.tenant_id = NEW.tenant_id AND n.order_id = NEW.order_id
   AND n.scheduled_at > fresh.scheduled_at) THEN
  RAISE EXCEPTION 'the next dose is not the one the prescriber saw' USING ERRCODE = '23514';
 END IF;
 IF EXISTS (SELECT 1 FROM medication_dose_records r WHERE r.tenant_id = NEW.tenant_id AND r.dose_id = NEW.missed_dose_id) THEN
  RAISE EXCEPTION 'a recorded dose is never replaced' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION medication_order_dose_replacements_guard() FROM PUBLIC;
CREATE TRIGGER medication_order_dose_replacements_guard BEFORE INSERT ON medication_order_dose_replacements FOR EACH ROW EXECUTE FUNCTION medication_order_dose_replacements_guard();

CREATE FUNCTION medication_dose_replaced_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF EXISTS (SELECT 1 FROM medication_order_dose_replacements x WHERE x.tenant_id = NEW.tenant_id AND x.missed_dose_id = NEW.dose_id) THEN
  RAISE EXCEPTION 'a dose with a new time is closed' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION medication_dose_replaced_guard() FROM PUBLIC;
CREATE TRIGGER medication_dose_checks_replaced_guard BEFORE INSERT ON medication_dose_checks FOR EACH ROW EXECUTE FUNCTION medication_dose_replaced_guard();
CREATE TRIGGER medication_dose_records_replaced_guard BEFORE INSERT ON medication_dose_records FOR EACH ROW EXECUTE FUNCTION medication_dose_replaced_guard();

-- ---------------------------------------------------------------- 2. a new allergy at a reassessment
ALTER TABLE medication_safety_assessments
 ADD COLUMN matched_allergies jsonb,
 ADD COLUMN allergy_match_reason text,
 ADD CONSTRAINT medication_safety_assessments_match_check CHECK (
  (matched_allergies IS NULL OR (jsonb_typeof(matched_allergies) = 'array' AND (allergy_match_reason IS NOT NULL OR outcome NOT IN ('PASS','OVERRIDDEN'))))
  AND (allergy_match_reason IS NULL OR (matched_allergies IS NOT NULL AND length(btrim(allergy_match_reason)) BETWEEN 2 AND 300)));
COMMENT ON COLUMN medication_safety_assessments.matched_allergies IS 'Allergies recorded after the signing that the medicine matches by name or family; NULL when there is none (V1390)';

-- ---------------------------------------------------------------- 3. controlled medicines
ALTER TABLE medication_order_versions ADD COLUMN controlled boolean;
COMMENT ON COLUMN medication_order_versions.controlled IS 'The formulary entry carried the restriction CONTROLLED; NULL on versions written before V1390, whose names are still compared';
CREATE FUNCTION medication_controlled_names() RETURNS TABLE(word text) LANGUAGE sql IMMUTABLE AS $n$
 VALUES
  ('morphin'),('diamorphin'),('heroin'),('hydromorphon'),('oxymorphon'),('oxycodon'),
  ('hydrocodon'),('dihydrocodein'),('codein'),('ethylmorphin'),('pholcodin'),('fentanyl'),
  ('sufentanil'),('alfentanil'),('remifentanil'),('carfentanil'),('pethidin'),('meperidin'),
  ('methadon'),('levomethadon'),('dextromoramid'),('piritramid'),('levorphanol'),('opium'),
  ('cocain'),('buprenorphin'),('pentazocin'),('amphetamin'),('amfetamin'),('dexamphetamin'),
  ('dexamfetamin'),('lisdexamfetamin'),('methylphenidat'),('secobarbital'),('pentobarbital'),('amobarbital'),
  ('flunitrazepam'),('skenan'),('actiskenan'),('moscontin'),('sevredol'),('oramorph'),
  ('durogesic'),('actiq'),('abstral'),('instanyl'),('sufenta'),('rapifen'),
  ('ultiva'),('oxycontin'),('oxynorm'),('dilaudid'),('dolosal'),('dolantin'),
  ('palfium'),('temgesic'),('subutex'),('suboxone'),('fortal'),('ritalin')
$n$;
REVOKE ALL ON FUNCTION medication_controlled_names() FROM PUBLIC;
-- True when a word of the name begins with one of the list, without regard to accents and capital letters.
CREATE FUNCTION medication_name_is_controlled(name text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $c$
 SELECT EXISTS (SELECT 1 FROM regexp_split_to_table(lower(translate(COALESCE(name, ''),
   'àâäáãåçéèêëíìîïñóòôöõúùûüýÿÀÂÄÁÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝŸ',
   'aaaaaaceeeeiiiinooooouuuuyyaaaaaaceeeeiiiinooooouuuuyy')), '[^a-z]+') AS w(part)
  JOIN medication_controlled_names() c ON starts_with(w.part, c.word))
$c$;
REVOKE ALL ON FUNCTION medication_name_is_controlled(text) FROM PUBLIC;
CREATE FUNCTION medication_dose_is_controlled(t uuid, dose uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $c$
 SELECT EXISTS (SELECT 1 FROM medication_order_doses d
  JOIN medication_orders o ON o.tenant_id = d.tenant_id AND o.order_id = d.order_id
  JOIN medication_order_versions v ON v.tenant_id = o.tenant_id AND v.order_id = o.order_id AND v.version = o.current_version
  WHERE d.tenant_id = t AND d.dose_id = dose AND (COALESCE(v.controlled, false) OR medication_name_is_controlled(v.medication_display)))
$c$;
REVOKE ALL ON FUNCTION medication_dose_is_controlled(uuid,uuid) FROM PUBLIC;
CREATE FUNCTION medication_dose_checks_controlled_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NOT NEW.witness_required AND medication_dose_is_controlled(NEW.tenant_id, NEW.dose_id) THEN
  RAISE EXCEPTION 'a controlled medicine always needs a witness' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION medication_dose_checks_controlled_guard() FROM PUBLIC;
CREATE TRIGGER medication_dose_checks_controlled_guard BEFORE INSERT ON medication_dose_checks FOR EACH ROW EXECUTE FUNCTION medication_dose_checks_controlled_guard();
CREATE FUNCTION medication_dose_records_controlled_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NEW.outcome = 'ADMINISTERED' AND NEW.witness_id IS NULL
   AND (medication_name_is_controlled(NEW.medication_display) OR medication_dose_is_controlled(NEW.tenant_id, NEW.dose_id)) THEN
  RAISE EXCEPTION 'a controlled medicine always needs a witness' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION medication_dose_records_controlled_guard() FROM PUBLIC;
CREATE TRIGGER medication_dose_records_controlled_guard BEFORE INSERT ON medication_dose_records FOR EACH ROW EXECUTE FUNCTION medication_dose_records_controlled_guard();

-- ---------------------------------------------------------------- 4. the second person for a dose given without scanning
-- The catalogue is V1385's plus one rule. The migration stops if another rule would be lost or change its default.
CREATE TEMPORARY TABLE rules_before_v1390 ON COMMIT DROP AS SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue();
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
 IF EXISTS (SELECT rule_key, default_on FROM rules_before_v1390 EXCEPT SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue()) THEN
  RAISE EXCEPTION 'V1390 would drop or change a workflow rule';
 END IF;
END
$same$;
ALTER TABLE medication_dose_checks ADD COLUMN manual_second_person_required boolean;
ALTER TABLE medication_dose_records ADD COLUMN manual_second_person_required boolean;
COMMENT ON COLUMN medication_dose_checks.manual_second_person_required IS 'Rule medication.manual_dose_second_person when a check was made without a scan; NULL after a scan and on rows before V1390, which needed a second person';
COMMENT ON COLUMN medication_dose_records.manual_second_person_required IS 'Copied by the database from the check this dose was given on (V1390)';
-- The names begin with a_ so that the stamp is set before the guards read it. What the caller sent is ignored.
CREATE FUNCTION medication_dose_checks_manual_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 NEW.manual_second_person_required := CASE WHEN NEW.verification_source = 'MANUAL'
  THEN clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'medication.manual_dose_second_person') END;
 RETURN NEW;
END
$stamp$;
REVOKE ALL ON FUNCTION medication_dose_checks_manual_stamp() FROM PUBLIC;
CREATE TRIGGER a_dose_check_manual_stamp BEFORE INSERT ON medication_dose_checks FOR EACH ROW EXECUTE FUNCTION medication_dose_checks_manual_stamp();
CREATE FUNCTION medication_dose_records_manual_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 NEW.manual_second_person_required := (SELECT k.manual_second_person_required FROM medication_dose_checks k
  WHERE k.tenant_id = NEW.tenant_id AND k.facility_id = NEW.facility_id AND k.check_id = NEW.check_id);
 RETURN NEW;
END
$stamp$;
REVOKE ALL ON FUNCTION medication_dose_records_manual_stamp() FROM PUBLIC;
CREATE TRIGGER a_dose_record_manual_stamp BEFORE INSERT ON medication_dose_records FOR EACH ROW EXECUTE FUNCTION medication_dose_records_manual_stamp();
-- V161 with one change each: the stamp. Anything but a clear "off" still needs the second person.
CREATE OR REPLACE FUNCTION medication_dose_checks_manual_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF (NEW.verification_source = 'MANUAL') <> (NEW.scan_unavailable_reason IS NOT NULL) THEN
  RAISE EXCEPTION 'a manual check states why no scan was made, and a scanned check does not' USING ERRCODE = '23514';
 END IF;
 IF NEW.verification_source = 'MANUAL' AND NOT NEW.witness_required AND NEW.manual_second_person_required IS NOT FALSE THEN
  RAISE EXCEPTION 'a manual check needs a second person' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE OR REPLACE FUNCTION medication_dose_records_manual_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NEW.check_id IS NOT NULL AND NEW.witness_id IS NULL AND NEW.manual_second_person_required IS NOT FALSE AND EXISTS (SELECT 1 FROM medication_dose_checks k
   WHERE k.tenant_id = NEW.tenant_id AND k.facility_id = NEW.facility_id AND k.check_id = NEW.check_id AND k.verification_source = 'MANUAL') THEN
  RAISE EXCEPTION 'a manually verified dose needs a second person' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;

-- ---------------------------------------------------------------- 5. the witness beside the nurse works by an approved job
ALTER TABLE medication_dose_witness_attestations ADD COLUMN witness_by_job boolean;
ALTER TABLE medication_dose_witness_attestations ADD CONSTRAINT medication_dose_witness_by_job_check CHECK (
 witness_by_job IS NOT TRUE OR (verification_mode IS NOT DISTINCT FROM 'BEDSIDE_PIN' AND pin_proof_hash IS NOT NULL));
COMMENT ON COLUMN medication_dose_witness_attestations.witness_by_job IS 'true: the register says nothing about the witness, and the PIN proof of the sign-in service names their approved job (V1390)';
ALTER TABLE professional_authority_job_uses ADD COLUMN witness_proof_hash text;
ALTER TABLE professional_authority_job_uses ADD CONSTRAINT professional_authority_job_uses_witness_check CHECK (
 witness_proof_hash IS NULL OR (witness_proof_hash ~ '^[0-9a-f]{64}$' AND operation = 'medication.witness'));
COMMENT ON COLUMN professional_authority_job_uses.witness_proof_hash IS 'Only for a witness beside the signed-in person: SHA-256 of the PIN proof that names the witness and their job (V1390)';
-- professional_authority_by_job (V1214) for another person than the signed-in one; every other condition is the same.
CREATE FUNCTION professional_authority_witness_by_job(t uuid, f uuid, person uuid, codes text[]) RETURNS bigint LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
 SELECT s.version FROM (SELECT version, work_by_job FROM professional_authority_settings
   WHERE tenant_id = t AND facility_id = f ORDER BY version DESC LIMIT 1) s
 WHERE s.work_by_job AND cardinality(codes) > 0
   AND person <> NULLIF(current_setting('app.actor_id', true), '')::uuid
   AND NOT EXISTS (SELECT 1 FROM professional_authority_grants g
     WHERE g.tenant_id = t AND g.facility_id = f AND g.practitioner_id = person AND g.privilege_code = ANY (codes))
   AND NOT EXISTS (SELECT 1 FROM practitioner_credentials c
     WHERE c.tenant_id = t AND c.facility_id = f AND c.practitioner_id = person AND (c.verification = 'REJECTED' OR c.revoked_at IS NOT NULL))
$$;
REVOKE ALL ON FUNCTION professional_authority_witness_by_job(uuid,uuid,uuid,text[]) FROM PUBLIC;
-- V1219 with one branch more: a use that carries the proof of a witness is checked with the function above.
CREATE OR REPLACE FUNCTION professional_authority_job_uses_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'the list of work done by job is append-only' USING ERRCODE = '23514'; END IF;
 IF NEW.witness_proof_hash IS NOT NULL THEN
  NEW.setting_version := professional_authority_witness_by_job(NEW.tenant_id, NEW.facility_id, NEW.practitioner_id, NEW.privilege_codes);
  IF NEW.setting_version IS NULL THEN RAISE EXCEPTION 'work by job is not allowed for this witness' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 NEW.setting_version := professional_authority_by_job(NEW.tenant_id, NEW.facility_id, NEW.practitioner_id, NEW.privilege_codes);
 IF NEW.setting_version IS NULL AND NOT (NEW.operation = 'note.signature'
   AND professional_signature_by_job(NEW.tenant_id, NEW.facility_id, NEW.practitioner_id, NEW.privilege_codes)) THEN
  RAISE EXCEPTION 'work by job is not allowed for this person' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
-- V1214 with one branch more: the witness beside the nurse.
CREATE OR REPLACE FUNCTION medication_dose_authority_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE codes text[]; r jsonb := to_jsonb(NEW); v bigint;
BEGIN
 SELECT ARRAY(SELECT jsonb_array_elements_text(p.payload -> 'requiredPrivilegeCodes')) INTO codes FROM medication_admin_policy p
  WHERE p.tenant_id = NEW.tenant_id AND p.status = 'ACTIVE';
 IF codes IS NULL THEN RAISE EXCEPTION 'policy_unconfigured' USING ERRCODE = '23514'; END IF;
 IF TG_TABLE_NAME = 'medication_dose_witness_attestations' AND r -> 'witness_by_job' = 'true'::jsonb THEN
  v := professional_authority_witness_by_job(NEW.tenant_id, NEW.facility_id, (r ->> 'witness_id')::uuid, codes);
  IF v IS NULL THEN RAISE EXCEPTION 'no_active_privilege' USING ERRCODE = '23514'; END IF;
  INSERT INTO professional_authority_job_uses (tenant_id, facility_id, practitioner_id, privilege_codes, operation, setting_version, witness_proof_hash)
   VALUES (NEW.tenant_id, NEW.facility_id, (r ->> 'witness_id')::uuid, codes, 'medication.witness', v, r ->> 'pin_proof_hash');
  NEW.by_job_setting_version := v;
  RETURN NEW;
 END IF;
 NEW.by_job_setting_version := professional_authority_require(NEW.tenant_id, NEW.facility_id, (r ->> TG_ARGV[0])::uuid, codes,
  (r ->> TG_ARGV[1])::timestamptz, TG_ARGV[2], 'no_active_privilege');
 RETURN NEW;
END
$guard$;

-- The M39 cell write fence covers the new table where it is installed.
DO $fence$
BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END
$fence$;
COMMIT;
