-- MEDICURIA V1590 (M01, M05, M06, M10, M12) - the last second-person checks that were fixed in the clinical service are settings (owner, 27 December 2026).
--   registration.unmerge_second_person       taking a joining of two records back, and saying whose record it is afterwards (V140, V172)
--   registration.codes_second_person          the hospital's own codes for identifiers and contacts (V031)
--   imaging.archive_second_person              the connection to the image archive, and the number a patient has there (V100, V190)
--   observation.held_second_person             a held measurement is released or thrown away (V050)
--   practitioner.credential_second_person     checking the licence of a professional that somebody recorded (V177)
--   incident.close_second_person               closing an incident report (V1120)
-- All are ON by default: two people, as before. Off: the same person may do both steps, when they hold both rights. The row keeps both names, the database
-- stamps the rule in force on it and never what a writer sent, and a decision by one person writes its own line in the audit log.
--   settings.switch_off_second_person          switching off a rule that asks for a second person takes a second person
-- Every rule that asks for a second person (clinical_workflow_rule_protected reads it from the name, so a new rule is covered) is switched off by two people:
-- the first administrator asks, with a reason; another one switches it off. Switching on again takes one person, and drops a wish that still waits. The guard
-- of the rules checks this. Off (settings.switch_off_second_person): one administrator switches the others off; that rule itself always takes two people.
-- A rule that is off today stays off.
-- The same step guards the choices kept in the settings of their own department (clinical_second_person_flags below), and the emergency hand-over accepted by
-- the person who sent it (there "on" is the loose value). The wish is stored in the same list, on the version of those settings: any change there drops it.
-- Repaired: a corrected measurement could not be verified by the person who corrected it although observation.verification_second_person is off by
-- default (V962 refused the row). The list now reads the same rule as the record.
-- Never a setting: nobody checks their own licence; a decided row never changes; audit in the same transaction.
-- No stored row changes. Undo: U1590. Apply R1590 straight after this file
BEGIN;
SET LOCAL lock_timeout = '10s';
-- The catalogue is read as it stands and written again with the rules added, so a rule of another file is never lost, whatever the order.
CREATE TEMPORARY TABLE rules_before_v1590 ON COMMIT DROP AS SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue();
DO $add$
DECLARE body text;
BEGIN
 SELECT string_agg(format('(%L, %s)', rule_key, CASE WHEN default_on THEN 'true' ELSE 'false' END), E',\n  ' ORDER BY n) INTO STRICT body FROM (
  SELECT rule_key, default_on, row_number() OVER () AS n FROM rules_before_v1590 WHERE rule_key NOT IN ('registration.unmerge_second_person', 'registration.codes_second_person', 'imaging.archive_second_person', 'observation.held_second_person', 'practitioner.credential_second_person', 'incident.close_second_person', 'settings.switch_off_second_person')
  UNION ALL VALUES ('registration.unmerge_second_person', true, 100000), ('registration.codes_second_person', true, 100001), ('imaging.archive_second_person', true, 100002), ('observation.held_second_person', true, 100003), ('practitioner.credential_second_person', true, 100004), ('incident.close_second_person', true, 100005), ('settings.switch_off_second_person', true, 100006)) x;
 EXECUTE 'CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS '
  || quote_literal(E'\n VALUES\n  ' || body || E'\n');
END
$add$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
DO $same$
BEGIN
 IF EXISTS (SELECT rule_key, default_on FROM rules_before_v1590 EXCEPT SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue()) THEN
  RAISE EXCEPTION 'V1590 would drop or change a workflow rule';
 END IF;
END
$same$;

-- ---------------------------------------------------------------- switching off a rule that protects patients takes two people
-- The value of a protected rule that weakens the protection: off, except for these rules, which weaken it when they are on.
CREATE FUNCTION clinical_workflow_rule_loose(p_key text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $p$
 SELECT p_key IN ('triage.emergency_handover_same_person', 'prescription.unknown_inputs_doctor_may_proceed')
$p$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_loose(text) FROM PUBLIC;
CREATE FUNCTION clinical_workflow_rule_protected(p_key text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $p$
 SELECT p_key ~ '(second_person|second_check|second_reader|second_review_required)$' OR clinical_workflow_rule_loose(p_key)
$p$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_protected(text) FROM PUBLIC;
-- The choices that protect a patient and live in the settings of a department: where each is kept, its loose value, and the value without a saved row.
-- One line here is enough for the database; the service asks with WorkflowRules.choiceWaits before it writes the new version.
CREATE FUNCTION clinical_second_person_flags() RETURNS TABLE (flag_key text, table_name text, column_name text, loose boolean, default_value boolean) LANGUAGE sql STABLE AS $p$
 VALUES ('orderFlow.triageSecondCheck'::text, 'clinical_order_flow_settings'::text, 'triage_priority_second_check'::text, false, false),
  ('observation.device_verification.second_person', 'observation_device_verification_approval_mode', 'second_person', false, false),
  ('m10.carePlan.secondPerson', 'nursing_care_plan_settings', 'second_person', false, false),
  ('m12.workflow.riskyScreeningSecondPerson', 'imaging_settings', 'risky_screening_second_person', false, false),
  ('maternity.newborn.confirm_single_person_allowed', 'maternity_newborn_settings', 'single_person_allowed', true, maternity_default_newborn_single_person()),
  ('m01.identityProof.registrarMayProve', 'patient_identity_proof_settings', 'registrar_may_prove', true, true),
  ('lab.analyserSecondPerson', 'lab_settings_versions', 'analyser_second_person', false, true),
  ('lab.outsideLabSecondPerson', 'lab_settings_versions', 'outside_lab_second_person', false, true),
  ('lab.paperRequestCallSecondPerson', 'lab_settings_versions', 'paper_call_second_person', false, false),
  ('lab.ownResultValidationAllowed', 'lab_settings_versions', 'own_result_validation_allowed', true, false),
  ('lab.managerMayApproveOwnProposal', 'lab_settings_versions', 'self_review_allowed', true, true),
  ('lab.retireSecondPerson', 'lab_settings_versions', 'retire_second_person', false, true),
  ('lab.samePersonMayReceive', 'lab_settings_versions', 'same_person_receipt_allowed', true, true),
  ('lab.qcStopOnFail', 'lab_settings_versions', 'qc_stop_on_fail', false, true),
  ('lab.emptyResultLinesAllowed', 'lab_settings_versions', 'empty_lines_allowed', true, true),
  ('lab.criticalPhoneAcknowledgement', 'lab_settings_versions', 'phone_acknowledgement', true, true),
  ('m08.manager.mayValidate', 'lab_settings_versions', 'manager_may_validate', true, true)
$p$;
REVOKE ALL ON FUNCTION clinical_second_person_flags() FROM PUBLIC;
CREATE FUNCTION clinical_second_person_flag(p_key text) RETURNS boolean LANGUAGE sql STABLE AS $p$
 SELECT EXISTS (SELECT 1 FROM clinical_second_person_flags() f WHERE f.flag_key = p_key)
$p$;
REVOKE ALL ON FUNCTION clinical_second_person_flag(text) FROM PUBLIC;
-- One wish for each version of a rule. It counts only while that version is in force, so a rule switched on again drops it. Append-only.
CREATE TABLE clinical_workflow_rule_off_requests (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 rule_key text NOT NULL CHECK (clinical_workflow_rule_protected(rule_key) OR clinical_second_person_flag(rule_key)),
 base_version bigint NOT NULL CHECK (base_version >= 0),
 command_id uuid NOT NULL,
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 requested_by uuid NOT NULL,
 requested_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, rule_key, base_version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE FUNCTION clinical_workflow_rule_off_requests_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN RAISE EXCEPTION 'a wish to switch a rule off is append-only' USING ERRCODE = '23514'; END $guard$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_off_requests_guard() FROM PUBLIC;
CREATE TRIGGER clinical_workflow_rule_off_requests_guard BEFORE UPDATE OR DELETE ON clinical_workflow_rule_off_requests FOR EACH ROW EXECUTE FUNCTION clinical_workflow_rule_off_requests_guard();
CREATE TRIGGER y_command_audit_added AFTER INSERT ON clinical_workflow_rule_off_requests FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('PLATFORM','settings.workflow_rule_off_asked','requested_by','','command_id','');
ALTER TABLE clinical_workflow_rule_off_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinical_workflow_rule_off_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON clinical_workflow_rule_off_requests FROM PUBLIC;
ALTER TABLE clinical_workflow_rules ADD COLUMN asked_by uuid;
COMMENT ON COLUMN clinical_workflow_rules.asked_by IS 'Who asked for a protected rule to be switched off; written by the database (V1590)';
-- The V504 guard, line for line, with the second person added.
CREATE OR REPLACE FUNCTION clinical_workflow_rules_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'workflow rules are append-only' USING ERRCODE = '23514'; END IF;
 IF NOT EXISTS (SELECT 1 FROM clinical_workflow_rule_catalogue() k WHERE k.rule_key = NEW.rule_key) THEN
  RAISE EXCEPTION 'unknown workflow rule %', NEW.rule_key USING ERRCODE = '23514';
 END IF;
 NEW.asked_by := NULL;
 IF clinical_workflow_rule_protected(NEW.rule_key) AND NEW.enabled = clinical_workflow_rule_loose(NEW.rule_key)
    AND clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, NEW.rule_key) <> NEW.enabled
    AND (NEW.rule_key = 'settings.switch_off_second_person' OR clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'settings.switch_off_second_person')) THEN
  SELECT q.requested_by INTO NEW.asked_by FROM clinical_workflow_rule_off_requests q WHERE q.tenant_id = NEW.tenant_id AND q.facility_id = NEW.facility_id
   AND q.rule_key = NEW.rule_key AND q.base_version = NEW.version - 1 AND q.requested_by <> NEW.changed_by;
  IF NEW.asked_by IS NULL THEN RAISE EXCEPTION 'switching off % needs a second person', NEW.rule_key USING ERRCODE = '23514'; END IF;
 END IF;
 RETURN NEW;
END $guard$;
-- The version in force of the settings that hold a choice, 0 before any change; null for a key that is not in the list.
CREATE FUNCTION clinical_second_person_flag_version(p_tenant uuid, p_facility uuid, p_key text) RETURNS bigint LANGUAGE plpgsql STABLE AS $p$
DECLARE t text; v bigint;
BEGIN
 SELECT f.table_name INTO t FROM clinical_second_person_flags() f WHERE f.flag_key = p_key;
 IF t IS NULL THEN RETURN NULL; END IF;
 EXECUTE format('SELECT COALESCE(max(s.version), 0) FROM %I s WHERE s.tenant_id = $1 AND s.facility_id = $2', t) INTO v USING p_tenant, p_facility;
 RETURN v;
END $p$;
REVOKE ALL ON FUNCTION clinical_second_person_flag_version(uuid, uuid, text) FROM PUBLIC;
-- A new version of those settings that reaches the loose value of a choice needs the wish of another person for the version before it.
CREATE FUNCTION clinical_second_person_flags_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE f record; held boolean; wanted boolean; asked uuid;
BEGIN
 IF NOT clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'settings.switch_off_second_person') THEN RETURN NEW; END IF;
 FOR f IN SELECT * FROM clinical_second_person_flags() g WHERE g.table_name = TG_TABLE_NAME LOOP
  EXECUTE format('SELECT s.%I FROM %I s WHERE s.tenant_id = $1 AND s.facility_id = $2 ORDER BY s.version DESC LIMIT 1', f.column_name, TG_TABLE_NAME)
   INTO held USING NEW.tenant_id, NEW.facility_id;
  held := COALESCE(held, f.default_value); wanted := COALESCE((to_jsonb(NEW)->>f.column_name)::boolean, f.default_value);
  IF wanted = f.loose AND held <> wanted THEN
   SELECT q.requested_by INTO asked FROM clinical_workflow_rule_off_requests q WHERE q.tenant_id = NEW.tenant_id AND q.facility_id = NEW.facility_id
    AND q.rule_key = f.flag_key AND q.base_version = NEW.version - 1 AND q.requested_by <> NEW.changed_by;
   IF asked IS NULL THEN RAISE EXCEPTION 'switching off % needs a second person', f.flag_key USING ERRCODE = '23514'; END IF;
  END IF;
 END LOOP;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION clinical_second_person_flags_guard() FROM PUBLIC;
DO $flags$
DECLARE t text;
BEGIN
 FOR t IN SELECT DISTINCT f.table_name FROM clinical_second_person_flags() f LOOP
  EXECUTE format('CREATE TRIGGER z_second_person_flags_guard BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION clinical_second_person_flags_guard()', t);
 END LOOP;
END $flags$;

-- ---------------------------------------------------------------- the rule in force, stamped on each decision
ALTER TABLE patient_unmerge_requests ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN patient_unmerge_requests.single_person_allowed IS 'True when the rule registration.unmerge_second_person was off at the decision (V1590)';
CREATE FUNCTION patient_unmerge_requests_rule_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 IF TG_OP = 'INSERT' THEN NEW.single_person_allowed := false; RETURN NEW; END IF;
 NEW.single_person_allowed := OLD.single_person_allowed;
 IF OLD.status = 'PENDING' AND NEW.status IN ('APPROVED','REJECTED') THEN
  NEW.single_person_allowed := NOT clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'registration.unmerge_second_person');
 END IF;
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION patient_unmerge_requests_rule_stamp() FROM PUBLIC;
CREATE TRIGGER a_patient_unmerge_requests_rule_stamp BEFORE INSERT OR UPDATE ON patient_unmerge_requests FOR EACH ROW EXECUTE FUNCTION patient_unmerge_requests_rule_stamp();
DO $names$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'patient_unmerge_requests'::regclass AND contype = 'c'
  AND position('decided_by <> requested_by' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE patient_unmerge_requests DROP CONSTRAINT %I', n);
END $names$;
ALTER TABLE patient_unmerge_requests ADD CONSTRAINT patient_unmerge_requests_second_person
 CHECK (decided_by IS NULL OR decided_by <> requested_by OR single_person_allowed);
CREATE TRIGGER y_one_person_decided_by AFTER UPDATE ON patient_unmerge_requests FOR EACH ROW WHEN (OLD.decided_by IS NULL AND NEW.decided_by = NEW.requested_by)
 EXECUTE FUNCTION clinical_change_audited('M01','patient.unmerge_one_person','decided_by','source_patient_id','','');

ALTER TABLE patient_reversal_items ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN patient_reversal_items.single_person_allowed IS 'True when the rule registration.unmerge_second_person was off at the decision (V1590)';
CREATE FUNCTION patient_reversal_items_rule_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 IF TG_OP = 'INSERT' THEN NEW.single_person_allowed := false; RETURN NEW; END IF;
 NEW.single_person_allowed := OLD.single_person_allowed;
 IF OLD.status = 'PROPOSED' AND NEW.status = 'ASSIGNED' THEN
  NEW.single_person_allowed := NOT clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'registration.unmerge_second_person');
 END IF;
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION patient_reversal_items_rule_stamp() FROM PUBLIC;
CREATE TRIGGER a_patient_reversal_items_rule_stamp BEFORE INSERT OR UPDATE ON patient_reversal_items FOR EACH ROW EXECUTE FUNCTION patient_reversal_items_rule_stamp();
DO $names$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'patient_reversal_items'::regclass AND contype = 'c'
  AND position('decided_by <> proposed_by' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE patient_reversal_items DROP CONSTRAINT %I', n);
END $names$;
ALTER TABLE patient_reversal_items ADD CONSTRAINT patient_reversal_items_second_person
 CHECK (decided_by IS NULL OR decided_by <> proposed_by OR single_person_allowed);
CREATE TRIGGER y_one_person_decided_by AFTER UPDATE ON patient_reversal_items FOR EACH ROW WHEN (OLD.decided_by IS NULL AND NEW.decided_by = NEW.proposed_by)
 EXECUTE FUNCTION clinical_change_audited('M01','patient.record_attributed_one_person','decided_by','filed_patient_id','','');

ALTER TABLE patient_attribute_codes ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN patient_attribute_codes.single_person_allowed IS 'True when the rule registration.codes_second_person was off at the decision (V1590)';
CREATE FUNCTION patient_attribute_codes_rule_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 IF TG_OP = 'INSERT' THEN NEW.single_person_allowed := false; RETURN NEW; END IF;
 NEW.single_person_allowed := OLD.single_person_allowed;
 IF OLD.status = 'PROPOSED' AND NEW.status IN ('ACTIVE','REJECTED') THEN
  NEW.single_person_allowed := NOT clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'registration.codes_second_person');
 END IF;
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION patient_attribute_codes_rule_stamp() FROM PUBLIC;
CREATE TRIGGER a_patient_attribute_codes_rule_stamp BEFORE INSERT OR UPDATE ON patient_attribute_codes FOR EACH ROW EXECUTE FUNCTION patient_attribute_codes_rule_stamp();
DO $names$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'patient_attribute_codes'::regclass AND contype = 'c'
  AND position('decided_by <> proposed_by' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE patient_attribute_codes DROP CONSTRAINT %I', n);
END $names$;
ALTER TABLE patient_attribute_codes ADD CONSTRAINT patient_attribute_codes_second_person
 CHECK (decided_by IS NULL OR decided_by <> proposed_by OR single_person_allowed);
CREATE TRIGGER y_one_person_decided_by AFTER UPDATE ON patient_attribute_codes FOR EACH ROW WHEN (OLD.decided_by IS NULL AND NEW.decided_by = NEW.proposed_by)
 EXECUTE FUNCTION clinical_change_audited('M01','settings.patient_code_one_person','decided_by','','','');

ALTER TABLE patient_attribute_codes ADD COLUMN retired_alone_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN patient_attribute_codes.retired_alone_allowed IS 'True when the rule registration.codes_second_person was off at the decision (V1590)';
CREATE FUNCTION patient_attribute_codes_retire_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 IF TG_OP = 'INSERT' THEN NEW.retired_alone_allowed := false; RETURN NEW; END IF;
 NEW.retired_alone_allowed := OLD.retired_alone_allowed;
 IF OLD.status = 'ACTIVE' AND NEW.status = 'RETIRED' THEN
  NEW.retired_alone_allowed := NOT clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'registration.codes_second_person');
 END IF;
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION patient_attribute_codes_retire_stamp() FROM PUBLIC;
CREATE TRIGGER a_patient_attribute_codes_retire_stamp BEFORE INSERT OR UPDATE ON patient_attribute_codes FOR EACH ROW EXECUTE FUNCTION patient_attribute_codes_retire_stamp();
DO $names$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'patient_attribute_codes'::regclass AND contype = 'c'
  AND position('retired_by <> decided_by' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE patient_attribute_codes DROP CONSTRAINT %I', n);
END $names$;
ALTER TABLE patient_attribute_codes ADD CONSTRAINT patient_attribute_codes_retire_second_person
 CHECK (retired_by IS NULL OR retired_by <> decided_by OR retired_alone_allowed);
CREATE TRIGGER y_one_person_retired_by AFTER UPDATE ON patient_attribute_codes FOR EACH ROW WHEN (OLD.retired_by IS NULL AND NEW.retired_by = NEW.decided_by)
 EXECUTE FUNCTION clinical_change_audited('M01','settings.patient_code_retired_one_person','retired_by','','','');

ALTER TABLE imaging_patient_identifiers ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN imaging_patient_identifiers.single_person_allowed IS 'True when the rule imaging.archive_second_person was off at the decision (V1590)';
CREATE FUNCTION imaging_patient_identifiers_rule_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 IF TG_OP = 'INSERT' THEN NEW.single_person_allowed := false; RETURN NEW; END IF;
 NEW.single_person_allowed := OLD.single_person_allowed;
 IF OLD.status = 'PROPOSED' AND NEW.status = 'ACTIVE' THEN
  NEW.single_person_allowed := NOT clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'imaging.archive_second_person');
 END IF;
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION imaging_patient_identifiers_rule_stamp() FROM PUBLIC;
CREATE TRIGGER a_imaging_patient_identifiers_rule_stamp BEFORE INSERT OR UPDATE ON imaging_patient_identifiers FOR EACH ROW EXECUTE FUNCTION imaging_patient_identifiers_rule_stamp();
DO $names$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'imaging_patient_identifiers'::regclass AND contype = 'c'
  AND position('approved_by <> proposed_by' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE imaging_patient_identifiers DROP CONSTRAINT %I', n);
END $names$;
ALTER TABLE imaging_patient_identifiers ADD CONSTRAINT imaging_patient_identifiers_second_person
 CHECK (approved_by IS NULL OR approved_by <> proposed_by OR single_person_allowed);
CREATE TRIGGER y_one_person_approved_by AFTER UPDATE ON imaging_patient_identifiers FOR EACH ROW WHEN (OLD.approved_by IS NULL AND NEW.approved_by = NEW.proposed_by)
 EXECUTE FUNCTION clinical_change_audited('M12','m12.patient_identifier_one_person','approved_by','patient_id','','');

ALTER TABLE observation_quarantine ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN observation_quarantine.single_person_allowed IS 'True when the rule observation.held_second_person was off at the decision (V1590)';
CREATE FUNCTION observation_quarantine_rule_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 IF TG_OP = 'INSERT' THEN NEW.single_person_allowed := false; RETURN NEW; END IF;
 NEW.single_person_allowed := OLD.single_person_allowed;
 IF OLD.status = 'QUARANTINED' AND NEW.status IN ('RELEASED','DISCARDED') THEN
  NEW.single_person_allowed := NOT clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'observation.held_second_person');
 END IF;
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION observation_quarantine_rule_stamp() FROM PUBLIC;
CREATE TRIGGER a_observation_quarantine_rule_stamp BEFORE INSERT OR UPDATE ON observation_quarantine FOR EACH ROW EXECUTE FUNCTION observation_quarantine_rule_stamp();
DO $names$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'observation_quarantine'::regclass AND contype = 'c'
  AND position('resolved_by <> quarantined_by' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE observation_quarantine DROP CONSTRAINT %I', n);
END $names$;
ALTER TABLE observation_quarantine ADD CONSTRAINT observation_quarantine_second_person
 CHECK (resolved_by IS NULL OR resolved_by <> quarantined_by OR single_person_allowed);
CREATE TRIGGER y_one_person_resolved_by AFTER UPDATE ON observation_quarantine FOR EACH ROW WHEN (OLD.resolved_by IS NULL AND NEW.resolved_by = NEW.quarantined_by)
 EXECUTE FUNCTION clinical_change_audited('M06','observation.held_decided_one_person','resolved_by','patient_id','','');

ALTER TABLE observation_correction_queue ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN observation_correction_queue.single_person_allowed IS 'True when the rule observation.verification_second_person was off at the decision (V1590)';
CREATE FUNCTION observation_correction_queue_rule_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 IF TG_OP = 'INSERT' THEN NEW.single_person_allowed := false; RETURN NEW; END IF;
 NEW.single_person_allowed := OLD.single_person_allowed;
 IF OLD.status = 'PENDING' AND NEW.status IN ('VERIFIED','REJECTED') THEN
  NEW.single_person_allowed := NOT clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'observation.verification_second_person');
 END IF;
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION observation_correction_queue_rule_stamp() FROM PUBLIC;
CREATE TRIGGER a_observation_correction_queue_rule_stamp BEFORE INSERT OR UPDATE ON observation_correction_queue FOR EACH ROW EXECUTE FUNCTION observation_correction_queue_rule_stamp();
DO $names$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'observation_correction_queue'::regclass AND contype = 'c'
  AND position('decided_by <> recorded_by' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE observation_correction_queue DROP CONSTRAINT %I', n);
END $names$;
ALTER TABLE observation_correction_queue ADD CONSTRAINT observation_correction_queue_second_person
 CHECK (decided_by IS NULL OR decided_by <> recorded_by OR single_person_allowed);

ALTER TABLE practitioner_credentials ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN practitioner_credentials.single_person_allowed IS 'True when the rule practitioner.credential_second_person was off at the decision (V1590)';
CREATE FUNCTION practitioner_credentials_rule_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 IF TG_OP = 'INSERT' THEN NEW.single_person_allowed := false; RETURN NEW; END IF;
 NEW.single_person_allowed := OLD.single_person_allowed;
 IF OLD.verification IS NULL AND NEW.verification IS NOT NULL THEN
  NEW.single_person_allowed := NOT clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'practitioner.credential_second_person');
 END IF;
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION practitioner_credentials_rule_stamp() FROM PUBLIC;
CREATE TRIGGER a_practitioner_credentials_rule_stamp BEFORE INSERT OR UPDATE ON practitioner_credentials FOR EACH ROW EXECUTE FUNCTION practitioner_credentials_rule_stamp();
DO $names$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'practitioner_credentials'::regclass AND contype = 'c'
  AND position('verified_by <> recorded_by' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE practitioner_credentials DROP CONSTRAINT %I', n);
END $names$;
ALTER TABLE practitioner_credentials ADD CONSTRAINT practitioner_credentials_second_person
 CHECK (verified_by IS NULL OR (verified_by <> practitioner_id AND (verified_by <> recorded_by OR single_person_allowed)));
CREATE TRIGGER y_one_person_verified_by AFTER UPDATE ON practitioner_credentials FOR EACH ROW WHEN (OLD.verified_by IS NULL AND NEW.verified_by = NEW.recorded_by)
 EXECUTE FUNCTION clinical_change_audited('M05','authority.credential_one_person','verified_by','','','');

-- The V177 guard, line for line: the stamp is written with the decision, so it is not one of the fixed columns.
CREATE OR REPLACE FUNCTION practitioner_credentials_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE fixed_old jsonb; fixed_new jsonb;
BEGIN
 IF TG_OP = 'INSERT' THEN
  IF NEW.verification IS NOT NULL OR NEW.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'a credential starts unverified' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'credentials are never deleted' USING ERRCODE = '23514'; END IF;
 fixed_old := to_jsonb(OLD) - ARRAY['verification','verification_ref','verified_by','verified_at','revoked_by','revoked_at','revoke_reason','single_person_allowed'];
 fixed_new := to_jsonb(NEW) - ARRAY['verification','verification_ref','verified_by','verified_at','revoked_by','revoked_at','revoke_reason','single_person_allowed'];
 IF fixed_old IS DISTINCT FROM fixed_new OR OLD.revoked_at IS NOT NULL
    OR (OLD.verification IS NULL AND (NEW.verification IS NULL OR NEW.revoked_at IS NOT NULL))
    OR (OLD.verification IS NOT NULL AND (ROW(NEW.verification,NEW.verification_ref,NEW.verified_by,NEW.verified_at)
         IS DISTINCT FROM ROW(OLD.verification,OLD.verification_ref,OLD.verified_by,OLD.verified_at) OR NEW.revoked_at IS NULL)) THEN
  RAISE EXCEPTION 'a credential is verified once and revoked once; nothing else changes' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;

-- Incidents: the reporter is on the report, so the V1399 guard compares them. Line for line, with the hospital's rule stamped on the event.
ALTER TABLE incident_follow_up_events ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN incident_follow_up_events.single_person_allowed IS 'True when the rule incident.close_second_person was off when the report was closed (V1590)';
CREATE OR REPLACE FUNCTION incident_follow_up_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE last_rev bigint; closed boolean; reporter uuid;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'incident follow-up is append-only' USING ERRCODE = '23514'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('incident:' || NEW.tenant_id::text || ':' || NEW.facility_id::text || ':' || NEW.incident_id::text, 0));
 SELECT reported_by INTO reporter FROM incident_reports
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND incident_id = NEW.incident_id;
 SELECT COALESCE(max(revision), 1), COALESCE(bool_or(kind = 'CLOSE'), false) INTO last_rev, closed FROM incident_follow_up_events
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND incident_id = NEW.incident_id;
 IF closed THEN RAISE EXCEPTION 'incident is closed' USING ERRCODE = '23514'; END IF;
 IF NEW.revision <> last_rev + 1 THEN RAISE EXCEPTION 'incident revision is stale' USING ERRCODE = '40001'; END IF;
 NEW.single_person_allowed := NEW.kind = 'CLOSE' AND NOT clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'incident.close_second_person');
 IF NEW.kind = 'CLOSE' AND NEW.recorded_by = reporter AND NOT NEW.single_person_allowed THEN
  RAISE EXCEPTION 'nobody closes an incident they reported' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;

-- The archive connection reads its own rule (V1541 kept two people for it).
CREATE OR REPLACE FUNCTION imaging_config_rule_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 IF TG_OP = 'INSERT' THEN NEW.single_person_allowed := false; RETURN NEW; END IF;
 NEW.single_person_allowed := OLD.single_person_allowed;
 IF OLD.status = 'DRAFT' AND NEW.status = 'ACTIVE' THEN
  NEW.single_person_allowed := NOT clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id,
   CASE WHEN NEW.config_kind = 'PACS_CONNECTION' THEN 'imaging.archive_second_person' ELSE 'imaging.lists_second_person' END);
 END IF;
 RETURN NEW;
END $stamp$;
COMMENT ON COLUMN imaging_config_items.single_person_allowed IS 'True when the rule imaging.lists_second_person (archive connection: imaging.archive_second_person, V1590) was off at the approval';

-- The new table is covered by the M39 cell write fence (V145).
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM public.m39_attach_cell_write_fence(); END IF;
END $fence$;
COMMIT;
