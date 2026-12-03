-- MEDICURIA V103 - M12 radiology report versions (FHIR R4 DiagnosticReport shape): authoring -> verification by a DIFFERENT person, amendment as a new version, nothing overwritten.
-- Separation of duties is enforced in the database (CHECK + trigger + RLS WITH CHECK bound to the session actor), not only in the service.
-- Report text is clinician-authored content; no template wording, terminology or critical-finding rule is supplied here (governed configuration, V100).
-- The report references the study by the acquisition (V102); it never embeds study bytes. Additive; authority-free (policies/grants: R103).

CREATE TABLE imaging_report_versions (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version_id uuid NOT NULL,
 command_id uuid NOT NULL,
 request_id uuid NOT NULL,
 version_no integer NOT NULL CHECK (version_no >= 1),
 kind text NOT NULL CHECK (kind IN ('ORIGINAL','AMENDMENT')),
 amends_version_id uuid,
 amendment_reason_code text CHECK (amendment_reason_code IS NULL OR amendment_reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 status text NOT NULL CHECK (status IN ('DRAFT','SUBMITTED','VERIFIED','RETURNED')),
 template_config_id uuid NOT NULL,
 findings text NOT NULL CHECK (length(findings) <= 20000),
 impression text NOT NULL CHECK (length(impression) <= 4000),
 comparison text NOT NULL CHECK (length(comparison) <= 4000),
 critical_finding boolean NOT NULL,
 critical_definition_id uuid,
 author_id uuid NOT NULL,
 authored_at timestamptz NOT NULL,
 submitted_at timestamptz,
 verified_by uuid,
 verified_at timestamptz,
 verify_authorization_ref text CHECK (verify_authorization_ref IS NULL OR verify_authorization_ref ~ '^[A-Za-z0-9:._/#-]{8,200}$'),
 returned_by uuid,
 returned_at timestamptz,
 return_reason_code text CHECK (return_reason_code IS NULL OR return_reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 row_version integer NOT NULL CHECK (row_version >= 1),
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9:._/#-]{8,200}$'),
 PRIMARY KEY (tenant_id, facility_id, version_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, request_id, version_no),
 FOREIGN KEY (tenant_id, facility_id, request_id) REFERENCES imaging_requests(tenant_id, facility_id, request_id),
 FOREIGN KEY (tenant_id, facility_id, template_config_id) REFERENCES imaging_config_items(tenant_id, facility_id, config_id),
 FOREIGN KEY (tenant_id, facility_id, critical_definition_id) REFERENCES imaging_config_items(tenant_id, facility_id, config_id),
 FOREIGN KEY (tenant_id, facility_id, amends_version_id) REFERENCES imaging_report_versions(tenant_id, facility_id, version_id),
 CHECK ((kind = 'AMENDMENT') = (amends_version_id IS NOT NULL) AND (kind = 'AMENDMENT') = (amendment_reason_code IS NOT NULL)),
 CHECK (critical_definition_id IS NULL OR critical_finding),
 CHECK (status = 'DRAFT' OR (btrim(findings) <> '' AND btrim(impression) <> '' AND submitted_at IS NOT NULL)),
 CHECK ((status = 'VERIFIED') = (verified_by IS NOT NULL AND verified_at IS NOT NULL AND verify_authorization_ref IS NOT NULL)),
 CHECK ((status = 'RETURNED') = (returned_by IS NOT NULL AND returned_at IS NOT NULL AND return_reason_code IS NOT NULL)),
 CHECK (verified_by IS NULL OR verified_by <> author_id),
 CHECK (returned_by IS NULL OR returned_by <> author_id)
);
-- At most one open (draft or awaiting verification) version per request: no competing drafts.
CREATE UNIQUE INDEX imaging_report_one_open ON imaging_report_versions(tenant_id, facility_id, request_id) WHERE status IN ('DRAFT','SUBMITTED');
ALTER TABLE imaging_report_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_report_versions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON imaging_report_versions FROM PUBLIC;

CREATE FUNCTION imaging_report_versions_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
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
 IF NEW.status = 'VERIFIED' AND NEW.verified_by = OLD.author_id THEN RAISE EXCEPTION 'separation of duties: the verifier must differ from the author' USING ERRCODE = '23514'; END IF;
 IF NEW.status = 'RETURNED' AND NEW.returned_by = OLD.author_id THEN RAISE EXCEPTION 'separation of duties: the reviewer must differ from the author' USING ERRCODE = '23514'; END IF;
 IF OLD.submitted_at IS NOT NULL AND NEW.submitted_at IS DISTINCT FROM OLD.submitted_at THEN RAISE EXCEPTION 'submission time is fixed' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER imaging_report_versions_guard BEFORE INSERT OR UPDATE OR DELETE ON imaging_report_versions FOR EACH ROW EXECUTE FUNCTION imaging_report_versions_guard();
