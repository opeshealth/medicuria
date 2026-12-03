-- MEDICURIA V100 - M12 imaging: GOVERNED CONFIGURATION (screening protocols, report templates, critical-finding definitions). DARK GATED BUILD, Issue #71.
-- The table ships EMPTY and no clinical content is authored here: the clinical authority supplies content through maker-checker (drafted_by <> approved_by,
-- enforced by CHECK and trigger, not only by the service). A version is immutable once inserted; activation retires the previous version, nothing is deleted.
-- With no ACTIVE row the module refuses to act (imaging_requests / report versions cannot be inserted without one). Additive; authority-free (policies/grants: R100).
-- Standards: HL7 FHIR R4 (ServiceRequest / DiagnosticReport are the shapes the workflow tables follow); DICOM modality codes are referenced by shape only.

CREATE TABLE imaging_config_items (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 config_id uuid NOT NULL,
 command_id uuid NOT NULL,
 config_kind text NOT NULL CHECK (config_kind IN ('SCREENING_PROTOCOL','REPORT_TEMPLATE','CRITICAL_FINDING_DEFINITION')),
 config_key text NOT NULL CHECK (config_key ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'),
 version integer NOT NULL CHECK (version >= 1),
 status text NOT NULL CHECK (status IN ('DRAFT','ACTIVE','RETIRED')),
 content jsonb NOT NULL CHECK (jsonb_typeof(content) = 'object' AND pg_column_size(content) <= 65536),
 content_digest bytea NOT NULL CHECK (octet_length(content_digest) = 32),
 drafted_by uuid NOT NULL,
 drafted_at timestamptz NOT NULL,
 draft_authorization_ref text NOT NULL CHECK (draft_authorization_ref ~ '^[A-Za-z0-9:._/#-]{8,200}$'),
 approved_by uuid,
 approved_at timestamptz,
 approve_authorization_ref text CHECK (approve_authorization_ref IS NULL OR approve_authorization_ref ~ '^[A-Za-z0-9:._/#-]{8,200}$'),
 retired_by uuid,
 retired_at timestamptz,
 PRIMARY KEY (tenant_id, facility_id, config_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, config_kind, config_key, version),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 CHECK ((approved_by IS NULL) = (approved_at IS NULL) AND (approved_by IS NULL) = (approve_authorization_ref IS NULL)),
 CHECK ((retired_by IS NULL) = (retired_at IS NULL)),
 CHECK (status <> 'DRAFT' OR (approved_by IS NULL AND retired_by IS NULL)),
 CHECK (status <> 'ACTIVE' OR (approved_by IS NOT NULL AND retired_by IS NULL)),
 CHECK ((status = 'RETIRED') = (retired_by IS NOT NULL)),
 CHECK (approved_by IS NULL OR approved_by <> drafted_by)
);
CREATE UNIQUE INDEX imaging_config_one_active ON imaging_config_items(tenant_id, facility_id, config_kind, config_key) WHERE status = 'ACTIVE';
ALTER TABLE imaging_config_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_config_items FORCE ROW LEVEL SECURITY;
REVOKE ALL ON imaging_config_items FROM PUBLIC;

CREATE FUNCTION imaging_config_items_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'imaging configuration is never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.status <> 'DRAFT' THEN RAISE EXCEPTION 'configuration enters as DRAFT' USING ERRCODE = '23514'; END IF;
  NEW.content_digest := sha256(convert_to(NEW.content::text, 'UTF8'));
  RETURN NEW;
 END IF;
 IF OLD.status = 'RETIRED' THEN RAISE EXCEPTION 'a retired configuration version is final' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.config_id,NEW.command_id,NEW.config_kind,NEW.config_key,NEW.version,NEW.content,NEW.content_digest,NEW.drafted_by,NEW.drafted_at,NEW.draft_authorization_ref)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.config_id,OLD.command_id,OLD.config_kind,OLD.config_key,OLD.version,OLD.content,OLD.content_digest,OLD.drafted_by,OLD.drafted_at,OLD.draft_authorization_ref) THEN
  RAISE EXCEPTION 'configuration content is immutable; draft a new version' USING ERRCODE = '23514';
 END IF;
 IF OLD.status = 'ACTIVE' AND (NEW.status <> 'RETIRED' OR ROW(NEW.approved_by,NEW.approved_at,NEW.approve_authorization_ref) IS DISTINCT FROM ROW(OLD.approved_by,OLD.approved_at,OLD.approve_authorization_ref)) THEN
  RAISE EXCEPTION 'an active configuration can only be retired' USING ERRCODE = '23514';
 END IF;
 IF OLD.status = 'DRAFT' AND NEW.status = 'ACTIVE' AND NEW.approved_by = OLD.drafted_by THEN
  RAISE EXCEPTION 'maker-checker: the approver must differ from the drafter' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER imaging_config_items_guard BEFORE INSERT OR UPDATE OR DELETE ON imaging_config_items FOR EACH ROW EXECUTE FUNCTION imaging_config_items_guard();
