-- MEDICURIA V1219 - the doctor finishes their own work alone (owner, 22 December 2026: "a doctor has final say at the hospital when it comes to their
-- notes and results and consultations and treatment"). Every step that made a doctor wait for a second person becomes a hospital rule, OFF by default.
-- 1. Eleven workflow rules (catalogue = V1216's plus these; the same keys and defaults are in org.medicuria.workflowrules.WorkflowRule).
-- 2. The database keeps each "not the same person" check and lets it read the rule in force, which a trigger STAMPS on the row when the step is
--    done: the application cannot choose the stamp. A row decided before this migration has no stamp and keeps the check as it was.
-- 3. A note may be signed by the right of the approved job when the register says nothing about the person (rule note.registration_before_signing off).
--    The signature is still listed as JOB_REGISTRATION_NOT_VERIFIED. A withdrawn, expired or rejected entry still refuses, and a hospital that recorded
--    "no" to authority.workByJobAllowed keeps that answer. Laboratory validation and doses are not touched.
-- Admission, transfer, measurement verification and notes live in the encrypted case: the service applies and stamps those rules (V513 pattern).
-- Unchanged: the automatic allergy, interaction and dose checks, the witness of a controlled drug, laboratory validation, append-only records.
-- Rollback: switch the rules on (one new version each); rows already written keep their stamp. Grants and the imaging policy: R1219.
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
  ('prescription.unknown_inputs_doctor_may_proceed', true), -- the same prescriber may go on after naming the safety information that is missing (V1217)
  -- M04 admission (V1216)
  ('admission.consent_required', false),            -- a bed is given only once the patient's consent to admission is recorded
  -- The doctor finishes alone (V1219): every rule below is off until a hospital wants a second person at that step
  ('note.registration_before_signing', false),      -- M05: the signer's professional registration is recorded and checked before a note is signed
  ('encounter.admission_second_person', false),     -- M04: somebody else approves the admission the doctor asked for
  ('encounter.transfer_second_person', false),      -- M04: somebody else accepts the transfer the doctor asked for
  ('encounter.outcome_second_person', false),       -- M04: somebody else confirms the outcome of a stay (discharge, death ...)
  ('emergency.outcome_second_person', false),       -- M03: somebody else confirms the outcome of an emergency case
  ('observation.verification_second_person', false),-- M06: somebody else verifies a measurement
  ('observation.alert_second_person', false),       -- M06: somebody else acknowledges the alert of a critical measurement
  ('allergy.reconciliation_second_person', false),  -- M07: somebody else confirms the allergy reconciliation
  ('medication.reconciliation_second_person', false),-- M08: somebody else confirms the medicines reconciliation
  ('medication.high_alert_second_check', false),    -- M08: somebody else checks a high-alert prescription before it is signed
  ('imaging.report_second_reader', false)           -- M12: a second reader verifies the imaging report
$c$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;

-- Stamps the rule in force when the deciding person (column TG_ARGV[1]) is recorded, and keeps that stamp afterwards.
CREATE FUNCTION clinical_second_person_stamp() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE who text := to_jsonb(NEW) ->> TG_ARGV[1];
BEGIN
 IF TG_OP = 'UPDATE' THEN
  IF who IS NOT DISTINCT FROM (to_jsonb(OLD) ->> TG_ARGV[1]) THEN NEW.second_person_required := OLD.second_person_required; RETURN NEW; END IF;
 END IF;
 NEW.second_person_required := CASE WHEN who IS NULL THEN NULL ELSE clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, TG_ARGV[0]) END;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION clinical_second_person_stamp() FROM PUBLIC;

-- The V041, V052, V062, V103 and V160 checks have generated names: find each by what it says, and stop if it is not there exactly once.
CREATE FUNCTION pg_temp.drop_same_person_check(t text, says text) RETURNS void LANGUAGE plpgsql AS $d$
DECLARE names text[];
BEGIN
 SELECT array_agg(conname::text) INTO names FROM pg_constraint WHERE conrelid = t::regclass AND contype = 'c' AND position(says IN pg_get_constraintdef(oid)) > 0;
 IF names IS NULL OR cardinality(names) <> 1 THEN RAISE EXCEPTION 'expected one check with "%" on %, found %', says, t, names; END IF;
 EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', t, names[1]);
END
$d$;
SELECT pg_temp.drop_same_person_check('encounter_outcomes', 'confirmed_by <> proposed_by');
ALTER TABLE encounter_outcomes ADD COLUMN second_person_required boolean;
CREATE TRIGGER a_second_person_stamp BEFORE INSERT OR UPDATE ON encounter_outcomes FOR EACH ROW EXECUTE FUNCTION clinical_second_person_stamp('encounter.outcome_second_person','confirmed_by');
ALTER TABLE encounter_outcomes ADD CONSTRAINT encounter_outcomes_second_person CHECK (confirmed_by IS NULL OR confirmed_by <> proposed_by OR second_person_required IS FALSE);
SELECT pg_temp.drop_same_person_check('observation_alerts', 'acknowledged_by <> raised_by');
ALTER TABLE observation_alerts ADD COLUMN second_person_required boolean;
CREATE TRIGGER a_second_person_stamp BEFORE INSERT OR UPDATE ON observation_alerts FOR EACH ROW EXECUTE FUNCTION clinical_second_person_stamp('observation.alert_second_person','acknowledged_by');
ALTER TABLE observation_alerts ADD CONSTRAINT observation_alerts_second_person CHECK (acknowledged_by IS NULL OR acknowledged_by <> raised_by OR second_person_required IS FALSE);
SELECT pg_temp.drop_same_person_check('allergy_reconciliations', 'decided_by <> prepared_by');
ALTER TABLE allergy_reconciliations ADD COLUMN second_person_required boolean;
CREATE TRIGGER a_second_person_stamp BEFORE INSERT OR UPDATE ON allergy_reconciliations FOR EACH ROW EXECUTE FUNCTION clinical_second_person_stamp('allergy.reconciliation_second_person','decided_by');
ALTER TABLE allergy_reconciliations ADD CONSTRAINT allergy_reconciliations_second_person CHECK (status NOT IN ('CONFIRMED','REJECTED') OR decided_by <> prepared_by OR second_person_required IS FALSE);
SELECT pg_temp.drop_same_person_check('medication_reconciliations', 'decided_by <> prepared_by');
ALTER TABLE medication_reconciliations ADD COLUMN second_person_required boolean;
CREATE TRIGGER a_second_person_stamp BEFORE INSERT OR UPDATE ON medication_reconciliations FOR EACH ROW EXECUTE FUNCTION clinical_second_person_stamp('medication.reconciliation_second_person','decided_by');
ALTER TABLE medication_reconciliations ADD CONSTRAINT medication_reconciliations_second_person CHECK (decided_by IS NULL OR decided_by <> prepared_by OR second_person_required IS FALSE);
SELECT pg_temp.drop_same_person_check('imaging_report_versions', 'verified_by <> author_id');
ALTER TABLE imaging_report_versions ADD COLUMN second_person_required boolean;
CREATE TRIGGER a_second_person_stamp BEFORE INSERT OR UPDATE ON imaging_report_versions FOR EACH ROW EXECUTE FUNCTION clinical_second_person_stamp('imaging.report_second_reader','verified_by');
ALTER TABLE imaging_report_versions ADD CONSTRAINT imaging_report_versions_second_person CHECK (verified_by IS NULL OR verified_by <> author_id OR second_person_required IS FALSE);

-- V103 with one change: the author may verify when no second reader is required.
CREATE OR REPLACE FUNCTION imaging_report_versions_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE r imaging_requests%ROWTYPE; t imaging_config_items%ROWTYPE; tgt imaging_report_versions%ROWTYPE;
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'report versions are never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  SELECT * INTO r FROM imaging_requests WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND request_id = NEW.request_id;
  IF NOT FOUND OR r.cancelled_at IS NOT NULL OR r.lifecycle_state NOT IN ('ACQUIRED','REPORTED','VERIFIED') THEN RAISE EXCEPTION 'a report needs an acquired, live request' USING ERRCODE = '23514'; END IF;
  IF NEW.status <> 'DRAFT' OR NEW.row_version <> 1 OR NEW.submitted_at IS NOT NULL THEN RAISE EXCEPTION 'a report version enters as DRAFT' USING ERRCODE = '23514'; END IF;
  SELECT * INTO t FROM imaging_config_items WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND config_id = NEW.template_config_id;
  IF NOT FOUND OR t.config_kind <> 'REPORT_TEMPLATE' OR t.status <> 'ACTIVE' OR t.config_key <> r.modality_code THEN
   RAISE EXCEPTION 'no ACTIVE governed report template for this modality: the module refuses to act on empty configuration' USING ERRCODE = '23514';
  END IF;
  IF NEW.critical_definition_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM imaging_config_items c WHERE c.tenant_id = NEW.tenant_id AND c.facility_id = NEW.facility_id
        AND c.config_id = NEW.critical_definition_id AND c.config_kind = 'CRITICAL_FINDING_DEFINITION' AND c.status = 'ACTIVE') THEN
   RAISE EXCEPTION 'the critical-finding definition is not an ACTIVE governed definition' USING ERRCODE = '23514';
  END IF;
  IF NEW.kind = 'ORIGINAL' THEN
   IF EXISTS (SELECT 1 FROM imaging_report_versions v WHERE v.tenant_id = NEW.tenant_id AND v.facility_id = NEW.facility_id AND v.request_id = NEW.request_id AND v.status IN ('SUBMITTED','VERIFIED')) THEN
    RAISE EXCEPTION 'an original report already exists; use an amendment' USING ERRCODE = '23514';
   END IF;
  ELSE
   SELECT * INTO tgt FROM imaging_report_versions WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND version_id = NEW.amends_version_id;
   IF NOT FOUND OR tgt.request_id <> NEW.request_id OR tgt.status <> 'VERIFIED' THEN RAISE EXCEPTION 'an amendment targets a verified version of the same request' USING ERRCODE = '23514'; END IF;
   IF EXISTS (SELECT 1 FROM imaging_report_versions v WHERE v.tenant_id = NEW.tenant_id AND v.facility_id = NEW.facility_id AND v.request_id = NEW.request_id AND v.status = 'VERIFIED' AND v.version_no > tgt.version_no) THEN
    RAISE EXCEPTION 'amend the latest verified version' USING ERRCODE = '23514';
   END IF;
  END IF;
  RETURN NEW;
 END IF;
 -- UPDATE: final states are final; identity of the version never changes; row_version advances by one.
 IF OLD.status IN ('VERIFIED','RETURNED') THEN RAISE EXCEPTION 'a verified or returned report version is final' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.version_id,NEW.command_id,NEW.request_id,NEW.version_no,NEW.kind,NEW.amends_version_id,NEW.amendment_reason_code,NEW.template_config_id,NEW.author_id,NEW.authored_at,NEW.authorization_ref)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.version_id,OLD.command_id,OLD.request_id,OLD.version_no,OLD.kind,OLD.amends_version_id,OLD.amendment_reason_code,OLD.template_config_id,OLD.author_id,OLD.authored_at,OLD.authorization_ref) THEN
  RAISE EXCEPTION 'report identity is immutable' USING ERRCODE = '23514';
 END IF;
 IF NEW.row_version <> OLD.row_version + 1 THEN RAISE EXCEPTION 'optimistic version must advance by one' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.findings,NEW.impression,NEW.comparison,NEW.critical_finding,NEW.critical_definition_id) IS DISTINCT FROM ROW(OLD.findings,OLD.impression,OLD.comparison,OLD.critical_finding,OLD.critical_definition_id)
    AND OLD.status <> 'DRAFT' THEN
  RAISE EXCEPTION 'submitted report content is immutable; amend or return it' USING ERRCODE = '23514';
 END IF;
 IF NEW.critical_definition_id IS NOT NULL AND NEW.critical_definition_id IS DISTINCT FROM OLD.critical_definition_id AND NOT EXISTS (SELECT 1 FROM imaging_config_items c
    WHERE c.tenant_id = NEW.tenant_id AND c.facility_id = NEW.facility_id AND c.config_id = NEW.critical_definition_id AND c.config_kind = 'CRITICAL_FINDING_DEFINITION' AND c.status = 'ACTIVE') THEN
  RAISE EXCEPTION 'the critical-finding definition is not an ACTIVE governed definition' USING ERRCODE = '23514';
 END IF;
 IF OLD.status = 'DRAFT' AND NEW.status NOT IN ('DRAFT','SUBMITTED') THEN RAISE EXCEPTION 'a draft is submitted before it is verified' USING ERRCODE = '23514'; END IF;
 IF OLD.status = 'SUBMITTED' AND NEW.status NOT IN ('VERIFIED','RETURNED') THEN RAISE EXCEPTION 'a submitted report is verified or returned' USING ERRCODE = '23514'; END IF;
 IF NEW.status = 'VERIFIED' AND NEW.verified_by = OLD.author_id AND NEW.second_person_required IS DISTINCT FROM false THEN RAISE EXCEPTION 'separation of duties: the verifier must differ from the author' USING ERRCODE = '23514'; END IF;
 IF NEW.status = 'RETURNED' AND NEW.returned_by = OLD.author_id THEN RAISE EXCEPTION 'separation of duties: the reviewer must differ from the author' USING ERRCODE = '23514'; END IF;
 IF OLD.submitted_at IS NOT NULL AND NEW.submitted_at IS DISTINCT FROM OLD.submitted_at THEN RAISE EXCEPTION 'submission time is fixed' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;

-- V845 with one change: the person who recorded the outcome may confirm it when the rule is off.
ALTER TABLE emergency_case_events ADD COLUMN second_person_required boolean;
CREATE OR REPLACE FUNCTION emergency_outcome_confirmation_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE o record;
BEGIN
 IF NEW.kind <> 'OUTCOME_CONFIRMED' THEN NEW.second_person_required := NULL; RETURN NEW; END IF;
 SELECT e.code, e.recorded_by, e.recorded_at INTO o FROM emergency_case_events e
  WHERE e.tenant_id = NEW.tenant_id AND e.facility_id = NEW.facility_id AND e.case_id = NEW.case_id AND e.kind = 'OUTCOME'
  ORDER BY e.recorded_at DESC, e.event_id DESC LIMIT 1;
 IF o.code IS NULL THEN RAISE EXCEPTION 'no outcome to confirm' USING ERRCODE = '23514'; END IF;
 IF o.code <> NEW.code THEN RAISE EXCEPTION 'confirmation must name the latest outcome' USING ERRCODE = '23514'; END IF;
 NEW.second_person_required := clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'emergency.outcome_second_person');
 IF o.recorded_by = NEW.recorded_by AND NEW.second_person_required THEN RAISE EXCEPTION 'an outcome is confirmed by a second person' USING ERRCODE = '23514'; END IF;
 IF EXISTS (SELECT 1 FROM emergency_case_events c WHERE c.tenant_id = NEW.tenant_id AND c.facility_id = NEW.facility_id AND c.case_id = NEW.case_id
   AND c.kind = 'OUTCOME_CONFIRMED' AND c.recorded_at >= o.recorded_at) THEN
  RAISE EXCEPTION 'outcome already confirmed' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;

-- V061 with one change: a high-alert prescription waits for a second person only when the rule is on.
ALTER TABLE medication_orders ADD COLUMN second_check_required boolean;
CREATE OR REPLACE FUNCTION medication_order_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE current_rev bigint; needs_check boolean;
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'orders are never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.status <> 'DRAFT' OR NEW.current_version <> 1 OR NEW.assessed_post_revision IS NOT NULL OR NEW.authorized_by IS NOT NULL THEN
   RAISE EXCEPTION 'an order starts as draft version 1' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
 END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.order_id,NEW.patient_id,NEW.encounter_id,NEW.prescriber_id,NEW.created_at) IS DISTINCT FROM ROW(OLD.tenant_id,OLD.facility_id,OLD.order_id,OLD.patient_id,OLD.encounter_id,OLD.prescriber_id,OLD.created_at) THEN
  RAISE EXCEPTION 'order identity columns are immutable' USING ERRCODE = '23514';
 END IF;
 IF NEW.current_version NOT IN (OLD.current_version, OLD.current_version + 1) THEN RAISE EXCEPTION 'order version advances by one' USING ERRCODE = '23514'; END IF;
 IF NEW.status <> OLD.status AND NOT (
    (OLD.status = 'DRAFT' AND NEW.status IN ('AUTHORIZED','CANCELLED'))
    OR (OLD.status = 'AUTHORIZED' AND NEW.status IN ('HELD','COMPLETED','DISCONTINUED','CANCELLED'))
    OR (OLD.status = 'HELD' AND NEW.status IN ('AUTHORIZED','COMPLETED','DISCONTINUED','CANCELLED'))) THEN
  RAISE EXCEPTION 'illegal order transition % -> %', OLD.status, NEW.status USING ERRCODE = '23514';
 END IF;
 IF NEW.status <> OLD.status AND NEW.current_version <> OLD.current_version + 1 THEN RAISE EXCEPTION 'a status change is a new version' USING ERRCODE = '23514'; END IF;
 IF OLD.status <> 'DRAFT' AND NEW.status = OLD.status AND NEW.current_version <> OLD.current_version THEN RAISE EXCEPTION 'only a draft is revised in place' USING ERRCODE = '23514'; END IF;
 IF NEW.status = 'AUTHORIZED' AND OLD.status <> 'AUTHORIZED' THEN
  SELECT s.safety_revision INTO current_rev FROM patient_safety_state s WHERE s.tenant_id = NEW.tenant_id AND s.patient_id = NEW.patient_id;
  IF NEW.authorized_by IS NULL OR NEW.assessed_post_revision IS NULL OR NEW.assessed_post_revision IS DISTINCT FROM current_rev THEN
   RAISE EXCEPTION 'authorization needs an assessment at the current safety revision' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM medication_safety_assessments a WHERE a.tenant_id = NEW.tenant_id AND a.order_id = NEW.order_id AND a.order_version = NEW.current_version AND a.kind = 'AUTHORIZE'
                 AND a.outcome IN ('PASS','OVERRIDDEN') AND a.post_revision = NEW.assessed_post_revision AND a.recorded_by = NEW.authorized_by) THEN
   RAISE EXCEPTION 'authorization needs a passing assessment of this version by the authorizer' USING ERRCODE = '23514';
  END IF;
  SELECT v.high_alert INTO needs_check FROM medication_order_versions v WHERE v.tenant_id = NEW.tenant_id AND v.order_id = NEW.order_id AND v.version = NEW.current_version;
  IF needs_check IS NULL THEN RAISE EXCEPTION 'the authorized version must exist first' USING ERRCODE = '23514'; END IF;
  -- V1219: the hospital rule decides whether a high-alert prescription waits for a second person; the answer is stamped on the order.
  NEW.second_check_required := needs_check AND clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'medication.high_alert_second_check');
  IF NEW.second_check_required AND NOT EXISTS (SELECT 1 FROM medication_independent_checks c WHERE c.tenant_id = NEW.tenant_id AND c.order_id = NEW.order_id AND c.order_version = OLD.current_version
                 AND c.checked_by <> NEW.prescriber_id AND c.checked_by <> NEW.authorized_by) THEN
   RAISE EXCEPTION 'a high-alert order needs an independent check by a third person' USING ERRCODE = '23514';
  END IF;
 ELSIF NEW.assessed_post_revision IS DISTINCT FROM OLD.assessed_post_revision THEN
  IF NEW.status NOT IN ('AUTHORIZED','HELD') OR NEW.assessed_post_revision IS NULL OR (OLD.assessed_post_revision IS NOT NULL AND NEW.assessed_post_revision <= OLD.assessed_post_revision)
     OR NOT EXISTS (SELECT 1 FROM medication_safety_assessments a WHERE a.tenant_id = NEW.tenant_id AND a.order_id = NEW.order_id AND a.kind = 'REASSESS' AND a.outcome = 'PASS' AND a.safety_revision = NEW.assessed_post_revision) THEN
   RAISE EXCEPTION 'the assessed revision only moves forward on a passing reassessment' USING ERRCODE = '23514';
  END IF;
 END IF;
 NEW.updated_at := transaction_timestamp();
 RETURN NEW;
END
$guard$;

-- May this signed-in person sign a clinical note by their job, the register saying nothing about them? Runs with the caller's rights.
CREATE FUNCTION professional_signature_by_job(t uuid, f uuid, person uuid, codes text[]) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
 SELECT COALESCE(cardinality(codes) > 0 AND person = NULLIF(current_setting('app.actor_id', true), '')::uuid
  AND NOT clinical_workflow_rule_on(t, f, 'note.registration_before_signing')
  AND COALESCE((SELECT s.work_by_job FROM professional_authority_settings s WHERE s.tenant_id = t AND s.facility_id = f ORDER BY s.version DESC LIMIT 1), true)
  AND NOT EXISTS (SELECT 1 FROM professional_authority_grants g
    WHERE g.tenant_id = t AND g.facility_id = f AND g.practitioner_id = person AND g.privilege_code = ANY (codes))
  AND NOT EXISTS (SELECT 1 FROM practitioner_credentials c
    WHERE c.tenant_id = t AND c.facility_id = f AND c.practitioner_id = person AND (c.verification = 'REJECTED' OR c.revoked_at IS NOT NULL)), false)
$$;
REVOKE ALL ON FUNCTION professional_signature_by_job(uuid,uuid,uuid,text[]) FROM PUBLIC;
-- NULL now means: a note signed by job under the rule note.registration_before_signing = off, with no version of authority.workByJobAllowed.
ALTER TABLE professional_authority_job_uses ALTER COLUMN setting_version DROP NOT NULL;
CREATE OR REPLACE FUNCTION professional_authority_job_uses_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'the list of work done by job is append-only' USING ERRCODE = '23514'; END IF;
 NEW.setting_version := professional_authority_by_job(NEW.tenant_id, NEW.facility_id, NEW.practitioner_id, NEW.privilege_codes);
 IF NEW.setting_version IS NULL AND NOT (NEW.operation = 'note.signature'
   AND professional_signature_by_job(NEW.tenant_id, NEW.facility_id, NEW.practitioner_id, NEW.privilege_codes)) THEN
  RAISE EXCEPTION 'work by job is not allowed for this person' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
COMMIT;
