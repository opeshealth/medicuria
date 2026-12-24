-- MEDICURIA V1420 (clinical-core) - an imaging report draft left by an absent author no longer blocks the examination.
-- Apply R1420 straight after this file
-- One open report per request (V103): until now only the author could finish it. A colleague who may verify closes the draft with a reason
-- (status RETURNED, never submitted) and writes the next version. Who wrote what never changes. The author still cannot return their own.
BEGIN;
DO $check$
DECLARE k text;
BEGIN
 FOR k IN SELECT conname FROM pg_constraint WHERE conrelid = 'imaging_report_versions'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%submitted_at IS NOT NULL%' LOOP
  EXECUTE format('ALTER TABLE imaging_report_versions DROP CONSTRAINT %I', k);
 END LOOP;
END
$check$;
ALTER TABLE imaging_report_versions ADD CONSTRAINT imaging_report_versions_submitted CHECK (status = 'DRAFT' OR (status = 'RETURNED' AND submitted_at IS NULL)
 OR (btrim(findings) <> '' AND btrim(impression) <> '' AND submitted_at IS NOT NULL));
-- V1219 with one change: a draft may also end as RETURNED.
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
 -- A colleague may close a draft its author left behind; its text stays as written, under its author's name.
 IF OLD.status = 'DRAFT' AND NEW.status NOT IN ('DRAFT','SUBMITTED','RETURNED') THEN RAISE EXCEPTION 'a draft is submitted before it is verified' USING ERRCODE = '23514'; END IF;
 IF OLD.status = 'DRAFT' AND NEW.status = 'RETURNED' AND (NEW.submitted_at IS NOT NULL OR ROW(NEW.findings,NEW.impression,NEW.comparison,NEW.critical_finding,NEW.critical_definition_id)
    IS DISTINCT FROM ROW(OLD.findings,OLD.impression,OLD.comparison,OLD.critical_finding,OLD.critical_definition_id)) THEN
  RAISE EXCEPTION 'a draft taken over keeps the text of its author' USING ERRCODE = '23514';
 END IF;
 IF OLD.status = 'SUBMITTED' AND NEW.status NOT IN ('VERIFIED','RETURNED') THEN RAISE EXCEPTION 'a submitted report is verified or returned' USING ERRCODE = '23514'; END IF;
 IF NEW.status = 'VERIFIED' AND NEW.verified_by = OLD.author_id AND NEW.second_person_required IS DISTINCT FROM false THEN RAISE EXCEPTION 'separation of duties: the verifier must differ from the author' USING ERRCODE = '23514'; END IF;
 IF NEW.status = 'RETURNED' AND NEW.returned_by = OLD.author_id THEN RAISE EXCEPTION 'separation of duties: the reviewer must differ from the author' USING ERRCODE = '23514'; END IF;
 IF OLD.submitted_at IS NOT NULL AND NEW.submitted_at IS DISTINCT FROM OLD.submitted_at THEN RAISE EXCEPTION 'submission time is fixed' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;
COMMIT;
