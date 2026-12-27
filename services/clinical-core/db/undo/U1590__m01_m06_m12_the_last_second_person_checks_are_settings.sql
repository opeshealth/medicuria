-- MEDICURIA U1590 - takes V1590 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It stops when the hospital decided about one of the rules, or when one person did both steps: the earlier checks refuse such a row.
-- The migrator's list (medicuria_migrator.applied) still names V1590 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout = '10s';
LOCK TABLE clinical_workflow_rules, clinical_workflow_rule_off_requests, imaging_config_items, incident_follow_up_events, patient_unmerge_requests, patient_reversal_items, patient_attribute_codes, imaging_patient_identifiers, observation_quarantine, observation_correction_queue, practitioner_credentials IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM clinical_workflow_rules WHERE rule_key IN ('registration.unmerge_second_person', 'registration.codes_second_person', 'imaging.archive_second_person', 'observation.held_second_person', 'practitioner.credential_second_person', 'incident.close_second_person', 'settings.switch_off_second_person'))
    OR EXISTS (SELECT 1 FROM clinical_workflow_rule_off_requests)
    OR EXISTS (SELECT 1 FROM imaging_config_items WHERE config_kind = 'PACS_CONNECTION' AND approved_by = drafted_by)
    OR EXISTS (SELECT 1 FROM incident_follow_up_events e JOIN incident_reports r USING (tenant_id, facility_id, incident_id) WHERE e.kind = 'CLOSE' AND e.recorded_by = r.reported_by)
    OR EXISTS (SELECT 1 FROM patient_unmerge_requests WHERE decided_by = requested_by)
    OR EXISTS (SELECT 1 FROM patient_reversal_items WHERE decided_by = proposed_by)
    OR EXISTS (SELECT 1 FROM patient_attribute_codes WHERE decided_by = proposed_by)
    OR EXISTS (SELECT 1 FROM patient_attribute_codes WHERE retired_by = decided_by)
    OR EXISTS (SELECT 1 FROM imaging_patient_identifiers WHERE approved_by = proposed_by)
    OR EXISTS (SELECT 1 FROM observation_quarantine WHERE resolved_by = quarantined_by)
    OR EXISTS (SELECT 1 FROM observation_correction_queue WHERE decided_by = recorded_by)
    OR EXISTS (SELECT 1 FROM practitioner_credentials WHERE verified_by = recorded_by) THEN
  RAISE EXCEPTION 'one person did both steps, somebody asked to switch a rule off, or the hospital decided about a rule of V1590: keep V1590';
 END IF;
END $u$;
DROP TRIGGER y_one_person_decided_by ON patient_unmerge_requests;
DROP TRIGGER a_patient_unmerge_requests_rule_stamp ON patient_unmerge_requests;
DROP FUNCTION patient_unmerge_requests_rule_stamp();
ALTER TABLE patient_unmerge_requests DROP CONSTRAINT patient_unmerge_requests_second_person;
ALTER TABLE patient_unmerge_requests DROP COLUMN single_person_allowed;
ALTER TABLE patient_unmerge_requests ADD CHECK (decided_by IS NULL OR decided_by <> requested_by);
DROP TRIGGER y_one_person_decided_by ON patient_reversal_items;
DROP TRIGGER a_patient_reversal_items_rule_stamp ON patient_reversal_items;
DROP FUNCTION patient_reversal_items_rule_stamp();
ALTER TABLE patient_reversal_items DROP CONSTRAINT patient_reversal_items_second_person;
ALTER TABLE patient_reversal_items DROP COLUMN single_person_allowed;
ALTER TABLE patient_reversal_items ADD CHECK (decided_by IS NULL OR decided_by <> proposed_by);
DROP TRIGGER y_one_person_decided_by ON patient_attribute_codes;
DROP TRIGGER a_patient_attribute_codes_rule_stamp ON patient_attribute_codes;
DROP FUNCTION patient_attribute_codes_rule_stamp();
ALTER TABLE patient_attribute_codes DROP CONSTRAINT patient_attribute_codes_second_person;
ALTER TABLE patient_attribute_codes DROP COLUMN single_person_allowed;
ALTER TABLE patient_attribute_codes ADD CHECK (decided_by IS NULL OR decided_by <> proposed_by);
DROP TRIGGER y_one_person_retired_by ON patient_attribute_codes;
DROP TRIGGER a_patient_attribute_codes_retire_stamp ON patient_attribute_codes;
DROP FUNCTION patient_attribute_codes_retire_stamp();
ALTER TABLE patient_attribute_codes DROP CONSTRAINT patient_attribute_codes_retire_second_person;
ALTER TABLE patient_attribute_codes DROP COLUMN retired_alone_allowed;
ALTER TABLE patient_attribute_codes ADD CHECK (retired_by IS NULL OR retired_by <> decided_by);
DROP TRIGGER y_one_person_approved_by ON imaging_patient_identifiers;
DROP TRIGGER a_imaging_patient_identifiers_rule_stamp ON imaging_patient_identifiers;
DROP FUNCTION imaging_patient_identifiers_rule_stamp();
ALTER TABLE imaging_patient_identifiers DROP CONSTRAINT imaging_patient_identifiers_second_person;
ALTER TABLE imaging_patient_identifiers DROP COLUMN single_person_allowed;
ALTER TABLE imaging_patient_identifiers ADD CONSTRAINT imaging_patient_identifier_maker_checker CHECK (approved_by IS NULL OR approved_by <> proposed_by);
DROP TRIGGER y_one_person_resolved_by ON observation_quarantine;
DROP TRIGGER a_observation_quarantine_rule_stamp ON observation_quarantine;
DROP FUNCTION observation_quarantine_rule_stamp();
ALTER TABLE observation_quarantine DROP CONSTRAINT observation_quarantine_second_person;
ALTER TABLE observation_quarantine DROP COLUMN single_person_allowed;
ALTER TABLE observation_quarantine ADD CHECK (resolved_by IS NULL OR resolved_by <> quarantined_by);
DROP TRIGGER a_observation_correction_queue_rule_stamp ON observation_correction_queue;
DROP FUNCTION observation_correction_queue_rule_stamp();
ALTER TABLE observation_correction_queue DROP CONSTRAINT observation_correction_queue_second_person;
ALTER TABLE observation_correction_queue DROP COLUMN single_person_allowed;
ALTER TABLE observation_correction_queue ADD CHECK (decided_by IS NULL OR decided_by <> recorded_by);
DROP TRIGGER y_one_person_verified_by ON practitioner_credentials;
DROP TRIGGER a_practitioner_credentials_rule_stamp ON practitioner_credentials;
DROP FUNCTION practitioner_credentials_rule_stamp();
ALTER TABLE practitioner_credentials DROP CONSTRAINT practitioner_credentials_second_person;
ALTER TABLE practitioner_credentials DROP COLUMN single_person_allowed;
ALTER TABLE practitioner_credentials ADD CHECK (verified_by IS NULL OR (verified_by <> practitioner_id AND verified_by <> recorded_by));
ALTER TABLE incident_follow_up_events DROP COLUMN single_person_allowed;
CREATE OR REPLACE FUNCTION practitioner_credentials_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE fixed_old jsonb; fixed_new jsonb;
BEGIN
 IF TG_OP = 'INSERT' THEN
  IF NEW.verification IS NOT NULL OR NEW.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'a credential starts unverified' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'credentials are never deleted' USING ERRCODE = '23514'; END IF;
 fixed_old := to_jsonb(OLD) - ARRAY['verification','verification_ref','verified_by','verified_at','revoked_by','revoked_at','revoke_reason'];
 fixed_new := to_jsonb(NEW) - ARRAY['verification','verification_ref','verified_by','verified_at','revoked_by','revoked_at','revoke_reason'];
 IF fixed_old IS DISTINCT FROM fixed_new OR OLD.revoked_at IS NOT NULL
    OR (OLD.verification IS NULL AND (NEW.verification IS NULL OR NEW.revoked_at IS NOT NULL))
    OR (OLD.verification IS NOT NULL AND (ROW(NEW.verification,NEW.verification_ref,NEW.verified_by,NEW.verified_at)
         IS DISTINCT FROM ROW(OLD.verification,OLD.verification_ref,OLD.verified_by,OLD.verified_at) OR NEW.revoked_at IS NULL)) THEN
  RAISE EXCEPTION 'a credential is verified once and revoked once; nothing else changes' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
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
 IF NEW.kind = 'CLOSE' AND NEW.recorded_by = reporter THEN
  RAISE EXCEPTION 'nobody closes an incident they reported' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
CREATE OR REPLACE FUNCTION imaging_config_rule_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 IF TG_OP = 'INSERT' THEN NEW.single_person_allowed := false; RETURN NEW; END IF;
 NEW.single_person_allowed := OLD.single_person_allowed;
 IF OLD.status = 'DRAFT' AND NEW.status = 'ACTIVE' THEN
  NEW.single_person_allowed := NEW.config_kind <> 'PACS_CONNECTION' AND NOT clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'imaging.lists_second_person');
 END IF;
 RETURN NEW;
END $stamp$;
CREATE OR REPLACE FUNCTION clinical_workflow_rules_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'workflow rules are append-only' USING ERRCODE = '23514'; END IF;
 IF NOT EXISTS (SELECT 1 FROM clinical_workflow_rule_catalogue() k WHERE k.rule_key = NEW.rule_key) THEN
  RAISE EXCEPTION 'unknown workflow rule %', NEW.rule_key USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
ALTER TABLE clinical_workflow_rules DROP COLUMN asked_by;
DO $flags$
DECLARE t text;
BEGIN
 FOR t IN SELECT DISTINCT f.table_name FROM clinical_second_person_flags() f LOOP EXECUTE format('DROP TRIGGER z_second_person_flags_guard ON %I', t); END LOOP;
END $flags$;
DROP FUNCTION clinical_second_person_flags_guard();
DROP FUNCTION clinical_second_person_flag_version(uuid, uuid, text);
DROP TABLE clinical_workflow_rule_off_requests;
DROP FUNCTION clinical_second_person_flag(text);
DROP FUNCTION clinical_second_person_flags();
DROP FUNCTION clinical_workflow_rule_loose(text);
DROP FUNCTION clinical_workflow_rule_off_requests_guard();
DROP FUNCTION clinical_workflow_rule_protected(text);
-- The catalogue as it stands now, without the rules.
DO $drop$
DECLARE body text;
BEGIN
 SELECT string_agg(format('(%L, %s)', rule_key, CASE WHEN default_on THEN 'true' ELSE 'false' END), E',\n  ' ORDER BY n) INTO STRICT body FROM (
  SELECT rule_key, default_on, row_number() OVER () AS n FROM clinical_workflow_rule_catalogue()) x
  WHERE rule_key NOT IN ('registration.unmerge_second_person', 'registration.codes_second_person', 'imaging.archive_second_person', 'observation.held_second_person', 'practitioner.credential_second_person', 'incident.close_second_person', 'settings.switch_off_second_person');
 EXECUTE 'CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS '
  || quote_literal(E'\n VALUES\n  ' || body || E'\n');
END
$drop$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
COMMIT;
