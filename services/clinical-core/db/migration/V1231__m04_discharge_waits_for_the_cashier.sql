-- MEDICURIA V1231 - M04: an unpaid inpatient's discharge waits for the cashier (owner decision, 22 December 2026).
-- The doctor signs the medical discharge at once, always. Only the last step, the one that frees the bed, asks billing (M19) first.
-- Hospital rule discharge.payment_before_bed_release, ON by default. Off: the bed is freed as before.
-- Never waits: a death that is recorded, an urgent transfer (with a recorded reason), a move to another bed, a placement made in error on which no ward
-- round and no fluid balance was recorded. When billing does not answer the ward
-- goes on with a recorded reason. A patient who cannot pay is released in billing by hospital management (operations-core V1325).
--  * discharge_payment_checks: what allowed the bed to be freed, who decided and why. Append-only, written in the transaction of the release.
--  * bed_assignments.discharge_payment_required: the rule in force when the bed was freed, stamped by the database. NULL = still in the bed, or freed before V1231.
--  * the database reads the same rule as the service: at commit, a stay ended as DISCHARGED needs its check, one ended as TRANSFERRED or BED_CHANGE its
--    check or the new bed that the same command gave, one ended in error its check once care was recorded, and one ended by a death that death.
-- Also here, because this migration replaces the catalogue of workflow rules (owner decisions, 22 December 2026):
--  * reception.emergency_visit_bypasses_payment is ON by default: an emergency never waits for payment. A hospital that stored its own choice keeps it.
--  * new rule triage.emergency_handover_same_person, ON by default: the person who sent an emergency handover may also accept it.
-- Rollback: switch the rule off (one new version). Grants and policies: R1231. Apply operations-core V1325 first, so that billing can answer.
BEGIN;
-- The catalogue is V1222's plus the two new rules and one new default. The migration stops if another rule would be lost or change its default.
CREATE TEMPORARY TABLE rules_before_v1231 ON COMMIT DROP AS SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue();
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
 IF EXISTS (SELECT rule_key, default_on OR rule_key = 'reception.emergency_visit_bypasses_payment' FROM rules_before_v1231 EXCEPT SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue()) THEN
  RAISE EXCEPTION 'V1231 would drop or change a workflow rule';
 END IF;
END
$same$;

CREATE TABLE discharge_payment_checks (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 check_id uuid NOT NULL,
 release_command_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 basis text NOT NULL CHECK (basis IN ('CLEARED','BILLING_SILENT','URGENT_TRANSFER')),
 billing_state text CHECK (billing_state ~ '^[A-Z][A-Z_]{1,39}$'),
 billing_ref text CHECK (length(billing_ref) BETWEEN 1 AND 120),
 reason text CHECK (length(btrim(reason)) BETWEEN 3 AND 500),
 decided_by uuid NOT NULL,
 decided_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, check_id),
 UNIQUE (tenant_id, facility_id, release_command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 -- a cleared bill names billing's answer; the two others name the person's reason
 CONSTRAINT discharge_payment_checks_basis CHECK (CASE WHEN basis='CLEARED' THEN billing_state IS NOT NULL AND billing_ref IS NOT NULL ELSE reason IS NOT NULL END)
);
CREATE INDEX discharge_payment_checks_encounter ON discharge_payment_checks (tenant_id, facility_id, encounter_id);
ALTER TABLE discharge_payment_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE discharge_payment_checks FORCE ROW LEVEL SECURITY;
REVOKE ALL ON discharge_payment_checks FROM PUBLIC;
CREATE FUNCTION discharge_payment_checks_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 RAISE EXCEPTION 'discharge payment checks are append-only' USING ERRCODE = '23514';
END $guard$;
REVOKE ALL ON FUNCTION discharge_payment_checks_guard() FROM PUBLIC;
CREATE TRIGGER discharge_payment_checks_guard BEFORE UPDATE OR DELETE ON discharge_payment_checks FOR EACH ROW EXECUTE FUNCTION discharge_payment_checks_guard();

ALTER TABLE bed_assignments ADD COLUMN discharge_payment_required boolean;
COMMENT ON COLUMN bed_assignments.discharge_payment_required IS 'discharge.payment_before_bed_release when the bed was freed, stamped by the database (V1231); NULL = still in the bed, or freed before V1231';
CREATE FUNCTION bed_assignments_payment_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 IF TG_OP = 'INSERT' THEN NEW.discharge_payment_required := NULL; RETURN NEW; END IF;
 NEW.discharge_payment_required := OLD.discharge_payment_required;
 IF OLD.released_at IS NULL AND NEW.released_at IS NOT NULL THEN
  NEW.discharge_payment_required := clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'discharge.payment_before_bed_release');
 END IF;
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION bed_assignments_payment_stamp() FROM PUBLIC;
CREATE TRIGGER bed_assignments_payment_stamp BEFORE INSERT OR UPDATE ON bed_assignments FOR EACH ROW EXECUTE FUNCTION bed_assignments_payment_stamp();

-- Care on the ward during this admission. A bed given in error has none: with care recorded the patient did stay, so leaving waits like any other.
CREATE FUNCTION bed_stay_has_care(t uuid, f uuid, e uuid) RETURNS boolean LANGUAGE sql STABLE AS $care$
 SELECT EXISTS (SELECT 1 FROM ward_rounds r WHERE r.tenant_id = t AND r.facility_id = f AND r.encounter_id = e)
  OR EXISTS (SELECT 1 FROM adt_fluid_balance_entries b WHERE b.tenant_id = t AND b.facility_id = f AND b.encounter_id = e)
$care$;
REVOKE ALL ON FUNCTION bed_stay_has_care(uuid, uuid, uuid) FROM PUBLIC;
-- The death is recorded: an outcome that was not withdrawn, or the doctor's confirmation of the death.
CREATE FUNCTION bed_stay_death_recorded(t uuid, f uuid, e uuid) RETURNS boolean LANGUAGE sql STABLE AS $death$
 SELECT EXISTS (SELECT 1 FROM encounter_outcomes o WHERE o.tenant_id = t AND o.facility_id = f AND o.encounter_id = e AND o.outcome = 'DECEASED' AND o.status <> 'WITHDRAWN')
  OR EXISTS (SELECT 1 FROM death_confirmations d WHERE d.tenant_id = t AND d.facility_id = f AND d.encounter_id = e)
$death$;
REVOKE ALL ON FUNCTION bed_stay_death_recorded(uuid, uuid, uuid) FROM PUBLIC;

-- Read at commit: a move to another bed first ends the old stay and then writes the new one, in one transaction.
CREATE FUNCTION bed_release_payment_checked() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NEW.discharge_payment_required IS NOT TRUE OR NEW.release_reason NOT IN ('DISCHARGED','TRANSFERRED','BED_CHANGE','ASSIGNED_IN_ERROR','DECEASED') THEN RETURN NULL; END IF;
 IF NEW.release_reason = 'DECEASED' THEN
  IF bed_stay_death_recorded(NEW.tenant_id, NEW.facility_id, NEW.encounter_id) THEN RETURN NULL; END IF;
  RAISE EXCEPTION 'record the death before the bed is freed' USING ERRCODE = '23514';
 END IF;
 IF NEW.release_reason = 'ASSIGNED_IN_ERROR' AND NOT bed_stay_has_care(NEW.tenant_id, NEW.facility_id, NEW.encounter_id) THEN RETURN NULL; END IF;
 -- an urgent transfer is the ground of a transfer, or of a discharge that a doctor signed
 IF EXISTS (SELECT 1 FROM discharge_payment_checks k WHERE k.tenant_id = NEW.tenant_id AND k.facility_id = NEW.facility_id
   AND k.release_command_id = NEW.release_command_id AND k.encounter_id = NEW.encounter_id
   AND (k.basis <> 'URGENT_TRANSFER' OR NEW.release_reason = 'TRANSFERRED' OR EXISTS (SELECT 1 FROM encounter_outcomes o WHERE o.tenant_id = NEW.tenant_id
     AND o.facility_id = NEW.facility_id AND o.encounter_id = NEW.encounter_id AND o.confirm_command_id = NEW.release_command_id AND o.outcome = 'DISCHARGED'))) THEN RETURN NULL; END IF;
 IF NEW.release_reason IN ('TRANSFERRED','BED_CHANGE') AND EXISTS (SELECT 1 FROM bed_assignments n WHERE n.tenant_id = NEW.tenant_id AND n.facility_id = NEW.facility_id
   AND n.command_id = NEW.release_command_id AND n.encounter_id = NEW.encounter_id) THEN RETURN NULL; END IF;
 RAISE EXCEPTION 'the bed of a patient who leaves is freed only after billing was asked' USING ERRCODE = '23514';
END $guard$;
REVOKE ALL ON FUNCTION bed_release_payment_checked() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER bed_release_payment_checked AFTER UPDATE ON bed_assignments DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW WHEN (OLD.released_at IS NULL AND NEW.released_at IS NOT NULL) EXECUTE FUNCTION bed_release_payment_checked();

-- The new table is covered by the M39 cell write fence (V145), same idempotent attach call as V1163.
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
