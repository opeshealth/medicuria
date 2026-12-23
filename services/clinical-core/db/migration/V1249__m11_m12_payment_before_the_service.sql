-- MEDICURIA V1249 - M11 and M12: the test and the scan are paid before they are done (owner decision, 23 December 2026).
-- An outpatient pays before the sample is taken and before the scan. Hospital rules, ON by default and for existing hospitals too:
--  * lab.payment_before_collection (workflow rule) and imaging_settings.payment_before_scan.
-- Never waits: a patient who is in a bed now, an emergency, an urgent order. What an insurer, a credit or an exemption covers counts as settled:
-- billing (M19) alone says so. When billing does not answer the service goes on, and the check says it. A person may go on with a recorded reason.
--  * service_payment_checks: the ground on which an ordered service was given. Append-only, written in the transaction of the service.
--  * the database reads the same rules: a sample is not collected and a patient is not checked in or scanned without that ground.
-- Rollback: switch the two rules off (one new version each). Grants and policies: R1249. Apply together with the service of the same release.
BEGIN;
-- The catalogue is V1231's plus one rule. The migration stops if another rule would be lost or change its default.
CREATE TEMPORARY TABLE rules_before_v1249 ON COMMIT DROP AS SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue();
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
 IF EXISTS (SELECT rule_key, default_on FROM rules_before_v1249 EXCEPT SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue()) THEN
  RAISE EXCEPTION 'V1249 would drop or change a workflow rule';
 END IF;
END
$same$;

CREATE TABLE service_payment_checks (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 check_id uuid NOT NULL,
 command_id uuid NOT NULL,
 service text NOT NULL CHECK (service IN ('LAB_TEST','IMAGING')),
 subject_id uuid NOT NULL,                      -- the laboratory order or the imaging request
 patient_id uuid NOT NULL,
 basis text NOT NULL CHECK (basis IN ('SETTLED','PAYS_LATER','BILLING_SILENT','RECEIPT','OVERRIDE')),
 billing_state text CHECK (billing_state ~ '^[A-Z][A-Z_]{1,39}$'),
 reason text CHECK (length(btrim(reason)) BETWEEN 3 AND 500),
 decided_by uuid NOT NULL,
 decided_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, check_id),
 UNIQUE (tenant_id, facility_id, service, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 -- a settled service names billing's answer; going on without payment names the person's reason
 CONSTRAINT service_payment_checks_basis CHECK (CASE basis WHEN 'SETTLED' THEN billing_state IS NOT NULL WHEN 'OVERRIDE' THEN reason IS NOT NULL ELSE true END)
);
COMMENT ON TABLE service_payment_checks IS 'Why an ordered service was given: paid or covered, pays later (admitted, emergency, urgent), billing silent, receipt shown, or a person''s reason (V1249).';
CREATE INDEX service_payment_checks_subject ON service_payment_checks (tenant_id, facility_id, service, subject_id);
CREATE INDEX service_payment_checks_patient ON service_payment_checks (tenant_id, patient_id);
ALTER TABLE service_payment_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_payment_checks FORCE ROW LEVEL SECURITY;
REVOKE ALL ON service_payment_checks FROM PUBLIC;
CREATE FUNCTION service_payment_checks_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 RAISE EXCEPTION 'service payment checks are append-only' USING ERRCODE = '23514';
END $guard$;
REVOKE ALL ON FUNCTION service_payment_checks_guard() FROM PUBLIC;
CREATE TRIGGER service_payment_checks_guard BEFORE UPDATE OR DELETE ON service_payment_checks FOR EACH ROW EXECUTE FUNCTION service_payment_checks_guard();

-- Whether a patient was an emergency at one moment: an arrival registered as an emergency (visit type, or the payment choice "pays later"), or an emergency
-- case. It ends with the visit (the outcome of the case, the confirmed end of the encounter, the discharge from the bed given for it, an ordinary visit on a
-- later day) and at the latest after the hours the hospital set (arrival setting emergencyPaysLaterHours, 72 unless changed). Five minutes are allowed
-- between the clocks of two servers, and for an order written just before the patient is registered.
CREATE FUNCTION patient_in_emergency(t uuid, f uuid, p uuid, moment timestamptz) RETURNS boolean LANGUAGE sql STABLE AS $emergency$
 SELECT EXISTS (SELECT 1 FROM (
    SELECT a.recorded_at AS at, q.triage_case_id AS case_id, q.encounter_id FROM consultation_arrivals a
     LEFT JOIN consultation_queue_entries q ON q.tenant_id = a.tenant_id AND q.facility_id = a.facility_id AND q.entry_id = a.entry_id
     WHERE a.tenant_id = t AND a.facility_id = f AND a.patient_id = p AND a.state = 'REGISTERED'
      AND (a.visit_type IS NOT DISTINCT FROM 'EMERGENCY' OR a.payment_intent IS NOT DISTINCT FROM 'EMERGENCY_PAY_LATER')
    UNION ALL SELECT i.created_at, i.case_id, NULL::uuid FROM m03_emergency_intakes i WHERE i.tenant_id = t AND i.facility_id = f AND i.patient_id = p
    UNION ALL SELECT k.recorded_at, k.case_id, NULL::uuid FROM m03_emergency_known_arrivals k WHERE k.tenant_id = t AND k.facility_id = f AND k.patient_id = p) e
  WHERE e.at <= moment + interval '5 minutes'
   AND e.at > moment - make_interval(hours => COALESCE((SELECT (s.options->>'emergencyPaysLaterHours')::integer FROM consultation_arrival_settings s
     WHERE s.tenant_id = t AND s.facility_id = f ORDER BY s.version DESC LIMIT 1), 72))
   -- the latest outcome counts: a corrected one replaces the one before. An admission ends with the bed, below.
   AND COALESCE((SELECT o.code FROM emergency_case_events o WHERE o.tenant_id = t AND o.facility_id = f AND o.case_id = e.case_id AND o.kind = 'OUTCOME'
     AND o.recorded_at <= moment ORDER BY o.recorded_at DESC, o.event_id DESC LIMIT 1), 'ADMITTED') = 'ADMITTED'
   AND NOT EXISTS (SELECT 1 FROM encounter_outcomes v WHERE v.tenant_id = t AND v.facility_id = f AND v.encounter_id = e.encounter_id
     AND v.status = 'CONFIRMED' AND v.confirmed_at <= moment)
   AND NOT EXISTS (SELECT 1 FROM bed_assignments b WHERE b.tenant_id = t AND b.facility_id = f AND b.patient_id = p AND b.assigned_at >= e.at
     AND b.release_reason = 'DISCHARGED' AND b.released_at <= moment)
   AND NOT EXISTS (SELECT 1 FROM consultation_arrivals a WHERE a.tenant_id = t AND a.facility_id = f AND a.patient_id = p AND a.state = 'REGISTERED'
     AND a.recorded_at <= moment AND a.service_day > (e.at AT TIME ZONE 'UTC')::date
     AND a.visit_type IS DISTINCT FROM 'EMERGENCY' AND a.payment_intent IS DISTINCT FROM 'EMERGENCY_PAY_LATER'))
$emergency$;
REVOKE ALL ON FUNCTION patient_in_emergency(uuid, uuid, uuid, timestamptz) FROM PUBLIC;
-- Who is treated before paying, the one rule of every service: a patient in a bed now, an emergency now, and what was ordered (moment "ordered") while the
-- patient was an emergency. Laboratory and imaging read it here; billing asks it for the pharmacy, the theatre, the blood bank and the ambulance.
CREATE FUNCTION patient_pays_later(t uuid, f uuid, p uuid, ordered timestamptz DEFAULT NULL) RETURNS boolean LANGUAGE sql STABLE AS $later$
 SELECT EXISTS (SELECT 1 FROM bed_assignments b WHERE b.tenant_id = t AND b.facility_id = f AND b.patient_id = p AND b.released_at IS NULL)
  OR patient_in_emergency(t, f, p, now())
  OR ordered IS NOT NULL AND patient_in_emergency(t, f, p, ordered)
$later$;
REVOKE ALL ON FUNCTION patient_pays_later(uuid, uuid, uuid, timestamptz) FROM PUBLIC;

CREATE FUNCTION service_payment_checked(t uuid, f uuid, s text, subject uuid) RETURNS boolean LANGUAGE sql STABLE AS $checked$
 SELECT EXISTS (SELECT 1 FROM service_payment_checks c WHERE c.tenant_id = t AND c.facility_id = f AND c.service = s AND c.subject_id = subject)
$checked$;
REVOKE ALL ON FUNCTION service_payment_checked(uuid, uuid, text, uuid) FROM PUBLIC;

-- Laboratory: before the sample is taken.
CREATE FUNCTION lab_payment_before_collection_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'lab.payment_before_collection')
    AND NOT service_payment_checked(NEW.tenant_id, NEW.facility_id, 'LAB_TEST', NEW.order_id) THEN
  RAISE EXCEPTION 'payment before the sample: ask billing first (facility setting)' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION lab_payment_before_collection_guard() FROM PUBLIC;
CREATE TRIGGER lab_payment_before_collection_guard BEFORE UPDATE ON lab_specimens FOR EACH ROW
 WHEN (OLD.status = 'AWAITING_COLLECTION' AND NEW.status = 'COLLECTED') EXECUTE FUNCTION lab_payment_before_collection_guard();

-- Imaging: the default becomes "on". payment_rule_saved says that the hospital's own form wrote the value: a version from before V1249 only repeated the
-- old default, unless the hospital had switched the rule on and off again.
ALTER TABLE imaging_settings
 ALTER COLUMN payment_before_scan SET DEFAULT true,
 ADD COLUMN payment_rule_saved boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN imaging_settings.payment_rule_saved IS 'true = payment_before_scan was written since V1249 and counts as it is';
CREATE OR REPLACE FUNCTION imaging_payment_before_scan(p_tenant uuid, p_facility uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT COALESCE((SELECT s.payment_before_scan OR NOT s.payment_rule_saved AND NOT EXISTS (SELECT 1 FROM imaging_settings e WHERE e.tenant_id = p_tenant
    AND e.facility_id = p_facility AND e.version < s.version AND e.payment_before_scan)
  FROM imaging_settings s WHERE s.tenant_id = p_tenant AND s.facility_id = p_facility ORDER BY s.version DESC LIMIT 1), true)
$f$;
-- The check-in guard of V871 also accepts the recorded ground; everything else in it is unchanged.
CREATE OR REPLACE FUNCTION imaging_payment_before_scan_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF OLD.arrived_at IS NULL AND NEW.arrived_at IS NOT NULL AND NEW.priority <> 'STAT' AND NEW.payment_receipt_ref IS NULL
    AND imaging_payment_before_scan(NEW.tenant_id, NEW.facility_id)
    AND NOT service_payment_checked(NEW.tenant_id, NEW.facility_id, 'IMAGING', NEW.request_id) THEN
  RAISE EXCEPTION 'payment before the scan: ask billing or record the cashier receipt (facility setting)' USING ERRCODE = '23514';
 END IF;
 IF OLD.payment_receipt_ref IS NOT NULL AND NEW.payment_receipt_ref IS DISTINCT FROM OLD.payment_receipt_ref THEN
  RAISE EXCEPTION 'a recorded receipt reference is never changed' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $g$;
-- A scan without a check-in (walk-in) needs the ground too. A patient who was checked in passed the guard above.
CREATE FUNCTION imaging_payment_before_acquisition_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF imaging_payment_before_scan(NEW.tenant_id, NEW.facility_id) AND NOT service_payment_checked(NEW.tenant_id, NEW.facility_id, 'IMAGING', NEW.request_id)
    AND EXISTS (SELECT 1 FROM imaging_requests r WHERE r.tenant_id = NEW.tenant_id AND r.facility_id = NEW.facility_id AND r.request_id = NEW.request_id
     AND r.arrived_at IS NULL AND r.priority <> 'STAT') THEN
  RAISE EXCEPTION 'payment before the scan: ask billing first (facility setting)' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $g$;
REVOKE ALL ON FUNCTION imaging_payment_before_acquisition_guard() FROM PUBLIC;
CREATE TRIGGER imaging_payment_before_acquisition_guard BEFORE INSERT ON imaging_acquisitions FOR EACH ROW EXECUTE FUNCTION imaging_payment_before_acquisition_guard();

-- The new table is covered by the M39 cell write fence (V145), same idempotent attach call as V1231.
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
