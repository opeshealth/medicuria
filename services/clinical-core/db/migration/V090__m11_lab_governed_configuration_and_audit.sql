-- MEDICURIA V090 - M11 laboratory: GOVERNED CONFIGURATION (ships EMPTY) and the hash-chained command audit. GATED BUILD, disabled by default
-- (Issue #71): nothing here is clinical approval. Additive and authority-free like V001-V086 (grants and policies live in db/runtime-authority/R090).
--
-- NO CLINICAL CONTENT: this migration inserts no row. The test catalogue, reference intervals, critical limits, rejection-reason set and escalation
-- timer are entered by a proposer citing a source (source_ref) and are activated by a DIFFERENT person (maker-checker, enforced by CHECK + trigger).
-- Terminology (LOINC / SNOMED CT / UCUM) is carried BY REFERENCE only: system + code are shape-checked, their meaning belongs to the M30 service.
-- With an empty table the laboratory refuses to order (no test), to reject a specimen (no reason set) and to flag any result (no interval/limit).
-- Standards that shape (never fill) this model: HL7 FHIR R4 ServiceRequest / Specimen / Observation / DiagnosticReport, ISO 15189 and CLSI GP33/AUTO
-- style positive specimen identification and two-step result verification, ISO 14971 hazard H05 (missed critical result).

CREATE TABLE lab_config_versions (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 config_id uuid NOT NULL,
 command_id uuid NOT NULL,
 config_kind text NOT NULL CHECK (config_kind IN ('TEST','REFERENCE_INTERVAL','CRITICAL_LIMIT','REJECTION_REASON','ESCALATION_TIMER')),
 test_code text CHECK (test_code IS NULL OR test_code ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$'),
 analyte_code text CHECK (analyte_code IS NULL OR analyte_code ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$'),
 unit text CHECK (unit IS NULL OR unit ~ '^[^[:space:]]{1,64}$'),
 reason_code text CHECK (reason_code IS NULL OR reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 display text CHECK (display IS NULL OR length(btrim(display)) BETWEEN 1 AND 200),
 terminology_system text CHECK (terminology_system IS NULL OR terminology_system ~ '^[A-Za-z0-9][A-Za-z0-9:/._\-]{1,127}$'),
 terminology_code text CHECK (terminology_code IS NULL OR terminology_code ~ '^[A-Za-z0-9][A-Za-z0-9._\-]{0,63}$'),
 specimen_type_code text CHECK (specimen_type_code IS NULL OR specimen_type_code ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$'),
 lower_bound numeric,
 upper_bound numeric,
 timer_seconds integer CHECK (timer_seconds IS NULL OR timer_seconds > 0),
 escalate_to_role_code text CHECK (escalate_to_role_code IS NULL OR escalate_to_role_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 version integer NOT NULL CHECK (version >= 1),
 source_ref text NOT NULL CHECK (length(btrim(source_ref)) BETWEEN 3 AND 300),
 config_key text GENERATED ALWAYS AS (config_kind || '|' || coalesce(test_code,'') || '|' || coalesce(analyte_code,'') || '|' || coalesce(unit,'') || '|' || coalesce(reason_code,'')) STORED,
 status text NOT NULL CHECK (status IN ('PROPOSED','ACTIVE','REJECTED','RETIRED')),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL,
 reviewed_by uuid,
 reviewed_at timestamptz,
 review_note text CHECK (review_note IS NULL OR length(btrim(review_note)) BETWEEN 1 AND 300),
 retired_by uuid,
 retired_at timestamptz,
 PRIMARY KEY (tenant_id, facility_id, config_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, config_key, version),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 -- exact shape per kind: a column that does not belong to the kind must be NULL
 CHECK (config_kind <> 'TEST' OR (test_code IS NOT NULL AND display IS NOT NULL AND terminology_system IS NOT NULL AND terminology_code IS NOT NULL AND specimen_type_code IS NOT NULL
   AND analyte_code IS NULL AND unit IS NULL AND reason_code IS NULL AND lower_bound IS NULL AND upper_bound IS NULL AND timer_seconds IS NULL AND escalate_to_role_code IS NULL)),
 CHECK (config_kind NOT IN ('REFERENCE_INTERVAL','CRITICAL_LIMIT') OR (test_code IS NOT NULL AND analyte_code IS NOT NULL AND unit IS NOT NULL AND (lower_bound IS NOT NULL OR upper_bound IS NOT NULL)
   AND reason_code IS NULL AND display IS NULL AND terminology_system IS NULL AND terminology_code IS NULL AND specimen_type_code IS NULL AND timer_seconds IS NULL AND escalate_to_role_code IS NULL)),
 CHECK (config_kind <> 'REJECTION_REASON' OR (reason_code IS NOT NULL AND display IS NOT NULL
   AND test_code IS NULL AND analyte_code IS NULL AND unit IS NULL AND terminology_system IS NULL AND terminology_code IS NULL AND specimen_type_code IS NULL AND lower_bound IS NULL AND upper_bound IS NULL AND timer_seconds IS NULL AND escalate_to_role_code IS NULL)),
 CHECK (config_kind <> 'ESCALATION_TIMER' OR (timer_seconds IS NOT NULL AND escalate_to_role_code IS NOT NULL
   AND test_code IS NULL AND analyte_code IS NULL AND unit IS NULL AND reason_code IS NULL AND display IS NULL AND terminology_system IS NULL AND terminology_code IS NULL AND specimen_type_code IS NULL AND lower_bound IS NULL AND upper_bound IS NULL)),
 CHECK (lower_bound IS NULL OR upper_bound IS NULL OR lower_bound <= upper_bound),
 -- maker-checker, enforced by the database: a reviewed row was reviewed by someone other than its proposer
 CHECK ((status = 'PROPOSED') = (reviewed_by IS NULL AND reviewed_at IS NULL)),
 CHECK (reviewed_by IS NULL OR reviewed_by <> proposed_by),
 CHECK (status <> 'REJECTED' OR review_note IS NOT NULL),
 CHECK ((status = 'RETIRED') = (retired_by IS NOT NULL AND retired_at IS NOT NULL))
);
CREATE UNIQUE INDEX lab_config_one_active ON lab_config_versions(tenant_id, facility_id, config_key) WHERE status = 'ACTIVE';
CREATE UNIQUE INDEX lab_config_one_proposed ON lab_config_versions(tenant_id, facility_id, config_key) WHERE status = 'PROPOSED';
CREATE INDEX lab_config_lookup_idx ON lab_config_versions(tenant_id, facility_id, config_kind, status);
ALTER TABLE lab_config_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_config_versions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_config_versions FROM PUBLIC;

-- Content is immutable once proposed (a change is a new version). Only PROPOSED -> ACTIVE | REJECTED and ACTIVE -> RETIRED; never deleted.
CREATE FUNCTION lab_config_versions_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'laboratory configuration is never deleted' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.config_id,NEW.command_id,NEW.config_kind,NEW.test_code,NEW.analyte_code,NEW.unit,NEW.reason_code,NEW.display,NEW.terminology_system,NEW.terminology_code,NEW.specimen_type_code,NEW.lower_bound,NEW.upper_bound,NEW.timer_seconds,NEW.escalate_to_role_code,NEW.version,NEW.source_ref,NEW.proposed_by,NEW.proposed_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.config_id,OLD.command_id,OLD.config_kind,OLD.test_code,OLD.analyte_code,OLD.unit,OLD.reason_code,OLD.display,OLD.terminology_system,OLD.terminology_code,OLD.specimen_type_code,OLD.lower_bound,OLD.upper_bound,OLD.timer_seconds,OLD.escalate_to_role_code,OLD.version,OLD.source_ref,OLD.proposed_by,OLD.proposed_at) THEN
  RAISE EXCEPTION 'configuration content is immutable; propose a new version' USING ERRCODE = '23514';
 END IF;
 IF NOT ((OLD.status = 'PROPOSED' AND NEW.status IN ('ACTIVE','REJECTED')) OR (OLD.status = 'ACTIVE' AND NEW.status = 'RETIRED')) THEN
  RAISE EXCEPTION 'invalid configuration transition % -> %', OLD.status, NEW.status USING ERRCODE = '23514';
 END IF;
 IF OLD.status = 'ACTIVE' AND ROW(NEW.reviewed_by,NEW.reviewed_at,NEW.review_note) IS DISTINCT FROM ROW(OLD.reviewed_by,OLD.reviewed_at,OLD.review_note) THEN
  RAISE EXCEPTION 'the activation review is final' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER lab_config_versions_guard BEFORE UPDATE OR DELETE ON lab_config_versions FOR EACH ROW EXECUTE FUNCTION lab_config_versions_guard();

-- Command audit: one row per accepted laboratory command, hash-chained per facility. The chain position and digests are computed BY THE DATABASE (trigger,
-- advisory lock per facility), so neither the service nor a caller of the runtime role can forge or reorder them. The row also carries the deployment's
-- authorization reference (MEDICURIA_M11_AUTHORIZATION_REF) and the request digest, and is the idempotency record of the command (unique command id).
CREATE TABLE lab_command_audit (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 audit_id uuid NOT NULL,
 audit_seq bigint NOT NULL,
 command_id uuid NOT NULL,
 operation text NOT NULL CHECK (operation ~ '^[a-z][a-z0-9_.]{2,80}$'),
 aggregate_type text NOT NULL CHECK (aggregate_type ~ '^[a-z][a-z0-9_]{2,60}$'),
 aggregate_id uuid NOT NULL,
 result_id uuid NOT NULL,
 request_digest text NOT NULL CHECK (request_digest ~ '^[0-9a-f]{64}$'),
 actor_id uuid NOT NULL,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 occurred_at timestamptz NOT NULL,
 previous_digest text NOT NULL CHECK (previous_digest ~ '^[0-9a-f]{64}$'),
 audit_digest text NOT NULL CHECK (audit_digest ~ '^[0-9a-f]{64}$'),
 PRIMARY KEY (tenant_id, facility_id, audit_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, audit_seq),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
ALTER TABLE lab_command_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_command_audit FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_command_audit FROM PUBLIC;

CREATE FUNCTION lab_command_audit_chain() RETURNS trigger LANGUAGE plpgsql AS $chain$
DECLARE prev_seq bigint; prev_digest text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tenant_id::text || '/' || NEW.facility_id::text, 90));
 SELECT audit_seq, audit_digest INTO prev_seq, prev_digest FROM lab_command_audit
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id ORDER BY audit_seq DESC LIMIT 1;
 NEW.audit_seq := coalesce(prev_seq, 0) + 1;
 NEW.previous_digest := coalesce(prev_digest, repeat('0', 64));
 NEW.occurred_at := transaction_timestamp();
 NEW.audit_digest := encode(sha256(convert_to(concat_ws('|', NEW.previous_digest, NEW.audit_seq, NEW.audit_id, NEW.command_id, NEW.operation, NEW.aggregate_type,
   NEW.aggregate_id, NEW.result_id, NEW.request_digest, NEW.actor_id, NEW.authorization_ref, NEW.occurred_at), 'UTF8')), 'hex');
 RETURN NEW;
END
$chain$;
CREATE TRIGGER lab_command_audit_chain BEFORE INSERT ON lab_command_audit FOR EACH ROW EXECUTE FUNCTION lab_command_audit_chain();
CREATE FUNCTION lab_command_audit_append_only() RETURNS trigger LANGUAGE plpgsql AS $ao$
BEGIN RAISE EXCEPTION 'the laboratory command audit is append-only' USING ERRCODE = '23514'; END
$ao$;
CREATE TRIGGER lab_command_audit_append_only BEFORE UPDATE OR DELETE ON lab_command_audit FOR EACH ROW EXECUTE FUNCTION lab_command_audit_append_only();
