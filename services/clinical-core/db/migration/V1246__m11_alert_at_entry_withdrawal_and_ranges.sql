-- MEDICURIA V1246 - M11 laboratory: repairs of the results workflow (22 December 2026). Additive; no row is changed.
-- 1. A critical value has its alert from the moment it is entered, not from its validation. The validation writes no second alert: readers take the state of
--    the value ("not yet validated", validated, replaced) from the result itself. A value entered before this migration gets its alert when it is validated.
-- 2. Two hospital choices on lab_settings_versions, both read here and by the service:
--      own_result_validation_allowed  lab.ownResultValidationAllowed. OFF unless the hospital switches it on: another person validates. ON is for a
--                                     laboratory with one person on duty; the value in force is stamped on the result and on the decision, and the report
--                                     says that the same person entered and validated the value. The right to validate and the qualification stay.
--      critical_escalation_minutes    lab.criticalEscalationMinutes: how long an alert waits for an answer before the doctors on duty are told. Used only
--                                     while the laboratory has no escalation timer of its own (config ESCALATION_TIMER), which comes first.
-- 3. A doctor who has the patient in care may acknowledge an alert in their own name (channel CARE_TEAM), and may be the clinician told by telephone.
-- 4. A received sample without a validated value can still be rejected (clotted, too little): the order goes back to "new sample needed".
-- 5. The answer of an outside laboratory that does not match goes back to "Sent" with a note (event MISMATCH).
-- 6. Normal ranges and critical limits may name a sex and an age band. A row without them applies to every patient, as before.
-- Grants, policies and the new outbox event: R1246. Rollback: restore the functions of V091, V093, V620, V1167 and V1214.
BEGIN;
-- ---------------------------------------------------------------- 2. settings
ALTER TABLE lab_settings_versions
 ADD COLUMN own_result_validation_allowed boolean NOT NULL DEFAULT false,
 ADD COLUMN critical_escalation_minutes integer NOT NULL DEFAULT 30 CHECK (critical_escalation_minutes BETWEEN 1 AND 1440);
COMMENT ON COLUMN lab_settings_versions.own_result_validation_allowed IS 'lab.ownResultValidationAllowed: true = a qualified person may validate a result they entered; false = another person must';
COMMENT ON COLUMN lab_settings_versions.critical_escalation_minutes IS 'lab.criticalEscalationMinutes: minutes before an unanswered critical alert goes to the doctors on duty, when no ESCALATION_TIMER is active';

-- The choice in force, for the triggers below. Runs with the caller's rights, so the row policies apply.
CREATE FUNCTION lab_own_result_validation(t uuid, f uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
 SELECT coalesce((SELECT s.own_result_validation_allowed FROM lab_settings_versions s
  WHERE s.tenant_id = t AND s.facility_id = f ORDER BY s.version DESC LIMIT 1), false)
$$;
REVOKE ALL ON FUNCTION lab_own_result_validation(uuid,uuid) FROM PUBLIC;

ALTER TABLE lab_results ADD COLUMN own_validation_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN lab_results.own_validation_allowed IS 'lab.ownResultValidationAllowed as it was when the result was validated; written by the database';
CREATE FUNCTION lab_results_own_validation_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 IF TG_OP = 'INSERT' THEN
  NEW.own_validation_allowed := false;
 ELSIF OLD.status = 'ENTERED' AND NEW.status = 'VERIFIED' THEN
  NEW.own_validation_allowed := lab_own_result_validation(NEW.tenant_id, NEW.facility_id);
 ELSE
  NEW.own_validation_allowed := OLD.own_validation_allowed;
 END IF;
 RETURN NEW;
END
$stamp$;
REVOKE ALL ON FUNCTION lab_results_own_validation_stamp() FROM PUBLIC;
CREATE TRIGGER lab_results_own_validation_stamp BEFORE INSERT OR UPDATE ON lab_results FOR EACH ROW EXECUTE FUNCTION lab_results_own_validation_stamp();

-- V092 wrote the two-person check without a name: it is found by what it says, and exactly one must be found.
DO $swap$
DECLARE hits text[];
BEGIN
 SELECT array_agg(conname::text) INTO hits FROM pg_constraint
  WHERE conrelid = 'lab_results'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%verified_by <> entered_by%';
 IF coalesce(cardinality(hits), 0) <> 1 THEN
  RAISE EXCEPTION 'V1246 expected one two-person check on lab_results, found %', coalesce(cardinality(hits), 0);
 END IF;
 EXECUTE format('ALTER TABLE lab_results DROP CONSTRAINT %I', hits[1]);
END
$swap$;
ALTER TABLE lab_results ADD CONSTRAINT lab_results_validated_by_another
 CHECK (verified_by IS NULL OR verified_by <> entered_by OR own_validation_allowed);

-- The decision says when the same person entered and validated. The trigger sets it; a caller cannot.
ALTER TABLE lab_result_verifications ADD COLUMN own_result boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN lab_result_verifications.own_result IS 'true = the person who entered the result validated it, as the hospital allowed (lab.ownResultValidationAllowed); written by the database';
-- V1214 with one change: the hospital's choice, for a validation only. A person never "returns" their own value; they correct it.
CREATE OR REPLACE FUNCTION lab_result_verifications_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE enterer uuid; st text;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'verification decisions are append-only' USING ERRCODE = '23514'; END IF;
 SELECT entered_by, status INTO enterer, st FROM lab_results
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND result_id = NEW.result_id;
 IF st IS DISTINCT FROM 'ENTERED' THEN RAISE EXCEPTION 'only an ENTERED result can be verified or returned' USING ERRCODE = '23514'; END IF;
 NEW.own_result := coalesce(enterer = NEW.verifier_id, false);
 IF NEW.own_result AND NOT (NEW.decision = 'VERIFIED' AND lab_own_result_validation(NEW.tenant_id, NEW.facility_id)) THEN
  RAISE EXCEPTION 'separation of duties: the person who entered a result cannot verify it' USING ERRCODE = '23514';
 END IF;
 NEW.by_job_setting_version := professional_authority_require(NEW.tenant_id, NEW.facility_id, NEW.verifier_id, ARRAY['LAB_RESULT_VERIFIER'],
  transaction_timestamp(), 'lab.result.decide', 'the verifier holds no current LAB_RESULT_VERIFIER qualification');
 RETURN NEW;
END
$guard$;
-- V1167 with the same choice: the person who accepted an analyser value may validate it too when the hospital allows it.
CREATE OR REPLACE FUNCTION lab_result_verifications_second_person() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE src text; accepter uuid; second_person boolean;
BEGIN
 NEW.acceptance_waived := false;
 IF NEW.decision <> 'VERIFIED' THEN RETURN NEW; END IF;
 SELECT source INTO src FROM lab_results WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND result_id = NEW.result_id;
 IF src IS DISTINCT FROM 'INBOUND_SUBMISSION' THEN RETURN NEW; END IF;
 SELECT accepted_by INTO accepter FROM lab_result_acceptances WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND result_id = NEW.result_id;
 IF accepter = NEW.verifier_id THEN
  IF NOT lab_own_result_validation(NEW.tenant_id, NEW.facility_id) THEN
   RAISE EXCEPTION 'separation of duties: the person who accepted an analyser result cannot verify it' USING ERRCODE = '23514';
  END IF;
  NEW.own_result := true;
 END IF;
 IF accepter IS NULL THEN
  SELECT analyser_second_person INTO second_person FROM lab_settings_versions
   WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id ORDER BY version DESC LIMIT 1;
  IF coalesce(second_person, true) THEN RAISE EXCEPTION 'acceptance_required' USING ERRCODE = '23514'; END IF;
  NEW.acceptance_waived := true;
 END IF;
 RETURN NEW;
END
$guard$;

-- ---------------------------------------------------------------- 1. the alert exists from the entry
CREATE OR REPLACE FUNCTION lab_results_critical_notified() RETURNS trigger LANGUAGE plpgsql AS $chk$
BEGIN
 IF NEW.status = 'VERIFIED' AND NEW.interpretation IN ('CRITICAL_LOW','CRITICAL_HIGH') AND NOT EXISTS (
    SELECT 1 FROM lab_critical_notifications n WHERE n.tenant_id = NEW.tenant_id AND n.facility_id = NEW.facility_id AND n.result_id = NEW.result_id) THEN
  RAISE EXCEPTION 'a verified critical result must have its critical-result notification (H05)' USING ERRCODE = '23514';
 END IF;
 IF TG_OP = 'INSERT' AND NEW.interpretation IN ('CRITICAL_LOW','CRITICAL_HIGH') AND NOT EXISTS (
    SELECT 1 FROM lab_critical_notifications n WHERE n.tenant_id = NEW.tenant_id AND n.facility_id = NEW.facility_id AND n.result_id = NEW.result_id) THEN
  RAISE EXCEPTION 'an entered critical value must have its critical-result notification (H05)' USING ERRCODE = '23514';
 END IF;
 RETURN NULL;
END
$chk$;
-- The time limit may now come from the hospital's setting instead of a laboratory timer row; every other fact of the shape stays.
DO $swap$
DECLARE hits text[];
BEGIN
 SELECT array_agg(conname::text) INTO hits FROM pg_constraint
  WHERE conrelid = 'lab_critical_notifications'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%timer_config_id IS NULL%';
 IF coalesce(cardinality(hits), 0) <> 1 THEN
  RAISE EXCEPTION 'V1246 expected one timer check on lab_critical_notifications, found %', coalesce(cardinality(hits), 0);
 END IF;
 EXECUTE format('ALTER TABLE lab_critical_notifications DROP CONSTRAINT %I', hits[1]);
END
$swap$;
ALTER TABLE lab_critical_notifications ADD CONSTRAINT lab_critical_notifications_timer_shape
 CHECK ((timer_config_id IS NULL OR timer_seconds IS NOT NULL) AND (timer_seconds IS NULL) = (due_at IS NULL) AND (timer_seconds IS NULL) = (escalate_to_role_code IS NULL));

-- ---------------------------------------------------------------- 3. who may acknowledge
ALTER TABLE lab_critical_notifications DROP CONSTRAINT lab_critical_notifications_ack_channel_check;
ALTER TABLE lab_critical_notifications ADD CONSTRAINT lab_critical_notifications_ack_channel_check
 CHECK (ack_channel IS NULL OR ack_channel IN ('RECIPIENT','ESCALATED','PHONE_READ_BACK','CARE_TEAM'));
-- V1167, except that before the escalation the clinician told may be another registered clinician than the one who ordered.
CREATE OR REPLACE FUNCTION lab_critical_phone_ack_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE allowed boolean;
BEGIN
 IF NEW.ack_channel IS DISTINCT FROM 'PHONE_READ_BACK' THEN RETURN NEW; END IF;
 SELECT phone_acknowledgement INTO allowed FROM lab_settings_versions
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id ORDER BY version DESC LIMIT 1;
 IF NOT coalesce(allowed, true) THEN RAISE EXCEPTION 'phone_ack_off' USING ERRCODE = '23514'; END IF;
 IF NEW.escalated_at IS NULL AND NEW.told_staff_id <> NEW.recipient_id AND NOT EXISTS (SELECT 1 FROM practitioner_registry p
   WHERE p.tenant_id = NEW.tenant_id AND p.facility_id = NEW.facility_id AND p.practitioner_id = NEW.told_staff_id) THEN
  RAISE EXCEPTION 'before the escalation only the requesting doctor or a registered clinician counts as told' USING ERRCODE = '23514';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM lab_critical_attempts t WHERE t.tenant_id = NEW.tenant_id AND t.facility_id = NEW.facility_id
   AND t.notification_id = NEW.notification_id AND t.outcome_code = 'REACHED' AND t.reached_staff_id = NEW.told_staff_id) THEN
  RAISE EXCEPTION 'a telephoned acknowledgement needs a recorded call that reached this clinician' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;

-- ---------------------------------------------------------------- 4. a received sample can still be rejected
-- V091 wrote these two checks without a name. A rejected sample now keeps the facts of its receipt.
DO $swap$
DECLARE hits text[]; n text;
BEGIN
 SELECT array_agg(conname::text) INTO hits FROM pg_constraint
  WHERE conrelid = 'lab_specimens'::regclass AND contype = 'c'
   AND (pg_get_constraintdef(oid) LIKE '%received_by IS NOT NULL%' OR pg_get_constraintdef(oid) LIKE '%receive_label_readback IS NOT NULL%');
 IF coalesce(cardinality(hits), 0) <> 2 THEN
  RAISE EXCEPTION 'V1246 expected two receipt checks on lab_specimens, found %', coalesce(cardinality(hits), 0);
 END IF;
 FOREACH n IN ARRAY hits LOOP EXECUTE format('ALTER TABLE lab_specimens DROP CONSTRAINT %I', n); END LOOP;
END
$swap$;
ALTER TABLE lab_specimens ADD CONSTRAINT lab_specimens_receipt_facts CHECK (
 (status <> 'RECEIVED' OR received_by IS NOT NULL)
 AND (received_by IS NULL OR status IN ('RECEIVED','REJECTED'))
 AND (received_by IS NULL) = (received_at IS NULL)
 AND (received_by IS NULL) = (receive_label_readback IS NULL)
 AND (received_by IS NULL) = (condition_acceptable IS NULL));
CREATE OR REPLACE FUNCTION lab_specimens_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'specimens are never deleted' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.specimen_id,NEW.order_id,NEW.patient_id,NEW.accession_no,NEW.specimen_type_code,NEW.replaces_specimen_id,NEW.created_by,NEW.created_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.specimen_id,OLD.order_id,OLD.patient_id,OLD.accession_no,OLD.specimen_type_code,OLD.replaces_specimen_id,OLD.created_by,OLD.created_at) THEN
  RAISE EXCEPTION 'specimen identity is immutable' USING ERRCODE = '23514';
 END IF;
 IF NOT ((OLD.status,NEW.status) IN (('AWAITING_COLLECTION','COLLECTED'),('COLLECTED','RECEIVED'),('COLLECTED','REJECTED'),('RECEIVED','REJECTED'))) THEN
  RAISE EXCEPTION 'invalid specimen transition % -> %', OLD.status, NEW.status USING ERRCODE = '23514';
 END IF;
 IF NEW.version <> OLD.version + 1 THEN RAISE EXCEPTION 'specimen version must advance by one' USING ERRCODE = '23514'; END IF;
 IF OLD.status <> 'AWAITING_COLLECTION' AND
    ROW(NEW.container_code,NEW.collected_by,NEW.collected_at,NEW.identifiers_verified,NEW.collect_label_readback) IS DISTINCT FROM
    ROW(OLD.container_code,OLD.collected_by,OLD.collected_at,OLD.identifiers_verified,OLD.collect_label_readback) THEN
  RAISE EXCEPTION 'collection facts are final' USING ERRCODE = '23514';
 END IF;
 IF OLD.status = 'RECEIVED' THEN
  IF ROW(NEW.received_by,NEW.received_at,NEW.receive_label_readback,NEW.condition_acceptable) IS DISTINCT FROM
     ROW(OLD.received_by,OLD.received_at,OLD.receive_label_readback,OLD.condition_acceptable) THEN
   RAISE EXCEPTION 'receipt facts are final' USING ERRCODE = '23514';
  END IF;
  -- A validated value is only ever corrected by a new version, and a waiting value is closed before its sample is rejected.
  IF EXISTS (SELECT 1 FROM lab_results r WHERE r.tenant_id = NEW.tenant_id AND r.facility_id = NEW.facility_id AND r.specimen_id = NEW.specimen_id
     AND r.status IN ('ENTERED','VERIFIED','AMENDED')) THEN
   RAISE EXCEPTION 'specimen_has_results' USING ERRCODE = '23514';
  END IF;
 END IF;
 RETURN NEW;
END
$guard$;
-- V091 with two more ways back to "new sample needed".
CREATE OR REPLACE FUNCTION lab_orders_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'laboratory orders are never deleted' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.order_id,NEW.command_id,NEW.patient_id,NEW.encounter_id,NEW.ordering_clinician_id,NEW.priority,NEW.indication,NEW.collection_constraints,NEW.requested_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.order_id,OLD.command_id,OLD.patient_id,OLD.encounter_id,OLD.ordering_clinician_id,OLD.priority,OLD.indication,OLD.collection_constraints,OLD.requested_at) THEN
  RAISE EXCEPTION 'order content is immutable' USING ERRCODE = '23514';
 END IF;
 IF NEW.status = OLD.status THEN
  IF ROW(NEW.accepted_by,NEW.accepted_at,NEW.cancelled_by,NEW.cancelled_at,NEW.cancel_reason_code) IS DISTINCT FROM ROW(OLD.accepted_by,OLD.accepted_at,OLD.cancelled_by,OLD.cancelled_at,OLD.cancel_reason_code) THEN
   RAISE EXCEPTION 'order acceptance and cancellation facts are final' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
 END IF;
 IF NOT ((OLD.status,NEW.status) IN (('REQUESTED','ACCEPTED'),('REQUESTED','CANCELLED'),('ACCEPTED','COLLECTED'),('ACCEPTED','CANCELLED'),('COLLECTED','RECEIVED'),
   ('COLLECTED','RECOLLECT_REQUIRED'),('ACCEPTED','RECOLLECT_REQUIRED'),('RECEIVED','RECOLLECT_REQUIRED'),('PROCESSED','RECOLLECT_REQUIRED'),
   ('RECOLLECT_REQUIRED','ACCEPTED'),('RECOLLECT_REQUIRED','COLLECTED'),('RECOLLECT_REQUIRED','CANCELLED'),('RECEIVED','PROCESSED'),('PROCESSED','VERIFIED'))) THEN
  RAISE EXCEPTION 'invalid order transition % -> %', OLD.status, NEW.status USING ERRCODE = '23514';
 END IF;
 IF NEW.version <> OLD.version + 1 THEN RAISE EXCEPTION 'order version must advance by one' USING ERRCODE = '23514'; END IF;
 IF OLD.accepted_by IS NOT NULL AND ROW(NEW.accepted_by,NEW.accepted_at) IS DISTINCT FROM ROW(OLD.accepted_by,OLD.accepted_at) THEN
  RAISE EXCEPTION 'order acceptance facts are final' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;

-- ---------------------------------------------------------------- 5. an outside answer that does not match
ALTER TABLE lab_sendout_events DROP CONSTRAINT lab_sendout_events_event_kind_check;
ALTER TABLE lab_sendout_events ADD CONSTRAINT lab_sendout_events_event_kind_check
 CHECK (event_kind IN ('DISPATCHED','RESULT_RECEIVED','REVIEWED','CANCELLED','MISMATCH') AND (event_kind <> 'MISMATCH' OR note IS NOT NULL));
CREATE OR REPLACE FUNCTION lab_sendouts_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'send-outs are never deleted' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.sendout_id,NEW.command_id,NEW.sendout_no,NEW.order_id,NEW.patient_id,NEW.test_text,NEW.outside_lab_id,
        NEW.reason_code,NEW.result_due_on,NEW.quoted_price,NEW.requested_by,NEW.requested_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.sendout_id,OLD.command_id,OLD.sendout_no,OLD.order_id,OLD.patient_id,OLD.test_text,OLD.outside_lab_id,
        OLD.reason_code,OLD.result_due_on,OLD.quoted_price,OLD.requested_by,OLD.requested_at) THEN
  RAISE EXCEPTION 'send-out identity is immutable' USING ERRCODE = '23514';
 END IF;
 IF NOT ((OLD.status='TO_SEND' AND NEW.status IN ('SENT','CANCELLED'))
      OR (OLD.status='SENT' AND NEW.status IN ('RESULT_RECEIVED','CANCELLED'))
      OR (OLD.status='RESULT_RECEIVED' AND NEW.status IN ('REVIEWED','SENT'))) THEN
  RAISE EXCEPTION 'send-out status cannot move from % to %', OLD.status, NEW.status USING ERRCODE = '23514';
 END IF;
 IF NEW.version <> OLD.version + 1 THEN RAISE EXCEPTION 'send-out version must advance by one' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;

-- ---------------------------------------------------------------- 6. ranges and critical limits by sex and age
-- No value is supplied here: the laboratory proposes each row with its source, as for every range. Age is in whole days since birth, both ends included.
ALTER TABLE lab_config_versions
 ADD COLUMN applies_to_sex text,
 ADD COLUMN age_from_days integer,
 ADD COLUMN age_to_days integer;
ALTER TABLE lab_config_versions ADD CONSTRAINT lab_config_versions_population CHECK (
 (applies_to_sex IS NULL OR applies_to_sex IN ('MALE','FEMALE'))
 AND (age_from_days IS NULL OR age_from_days BETWEEN 0 AND 55000) AND (age_to_days IS NULL OR age_to_days BETWEEN 0 AND 55000)
 AND (age_from_days IS NULL OR age_to_days IS NULL OR age_from_days <= age_to_days)
 AND (config_kind IN ('REFERENCE_INTERVAL','CRITICAL_LIMIT') OR (applies_to_sex IS NULL AND age_from_days IS NULL AND age_to_days IS NULL)));
-- One active and one proposed version per line AND population. The key of a row without a population is what it was, letter for letter.
ALTER TABLE lab_config_versions ALTER COLUMN config_key SET EXPRESSION AS (
 config_kind || '|' || coalesce(test_code,'') || '|' || coalesce(analyte_code,'') || '|' || coalesce(unit,'') || '|' || coalesce(reason_code,'')
 || CASE WHEN applies_to_sex IS NULL AND age_from_days IS NULL AND age_to_days IS NULL THEN ''
    ELSE '|' || coalesce(applies_to_sex,'') || '|' || coalesce(age_from_days::text,'') || '|' || coalesce(age_to_days::text,'') END);
CREATE FUNCTION lab_config_population_final() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF ROW(NEW.applies_to_sex,NEW.age_from_days,NEW.age_to_days) IS DISTINCT FROM ROW(OLD.applies_to_sex,OLD.age_from_days,OLD.age_to_days) THEN
  RAISE EXCEPTION 'configuration content is immutable; propose a new version' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION lab_config_population_final() FROM PUBLIC;
CREATE TRIGGER lab_config_population_final BEFORE UPDATE ON lab_config_versions FOR EACH ROW EXECUTE FUNCTION lab_config_population_final();
COMMIT;
