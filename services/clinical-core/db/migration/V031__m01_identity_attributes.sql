-- M01 V031: governed attribute codes, encrypted patient attributes (identifiers with issuer, contacts, address, aliases) and the search audit.
-- Authority-free (no GRANT/POLICY; see R031). No seed rows: identifier systems and contact uses are hospital configuration, and with none active every write fails closed.
-- Values never appear in a plaintext column: payload is an AES-256-GCM envelope sealed by the service; identifier_token is a keyed 32-byte HMAC computed by the service.
-- patient_identifier_tokens (V003) is deliberately not reused: it has no facility, issuer or envelope column and its tenant-wide primary key would reveal across facilities that an identifier exists.
CREATE TABLE patient_attribute_codes (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 code_id uuid NOT NULL,
 code_kind text NOT NULL CHECK (code_kind IN ('IDENTIFIER_SYSTEM','CONTACT_USE')),
 code text NOT NULL CHECK (code ~ '^[A-Za-z0-9._:-]{1,120}$'),
 label_en text NOT NULL CHECK (length(btrim(label_en)) BETWEEN 1 AND 120),
 label_fr text NOT NULL CHECK (length(btrim(label_fr)) BETWEEN 1 AND 120),
 issuer_required boolean NOT NULL,
 status text NOT NULL CHECK (status IN ('PROPOSED','ACTIVE','REJECTED','RETIRED')),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL,
 propose_reason text NOT NULL,
 propose_command uuid NOT NULL,
 decided_by uuid,
 decided_at timestamptz,
 decision_reason text,
 decide_command uuid,
 retired_by uuid,
 retired_at timestamptz,
 retire_reason text,
 retire_command uuid,
 PRIMARY KEY (tenant_id, facility_id, code_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 UNIQUE (tenant_id, facility_id, propose_command),
 CHECK (decided_by IS NULL OR decided_by <> proposed_by),
 CHECK (retired_by IS NULL OR retired_by <> decided_by),
 CHECK ((status = 'PROPOSED') = (decided_by IS NULL)),
 CHECK ((status = 'RETIRED') = (retired_by IS NOT NULL)),
 CHECK (code_kind = 'IDENTIFIER_SYSTEM' OR NOT issuer_required)
);
CREATE UNIQUE INDEX patient_attribute_codes_live_uq ON patient_attribute_codes(tenant_id, facility_id, code_kind, code) WHERE status IN ('PROPOSED','ACTIVE');
CREATE FUNCTION m01_attribute_code_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'attribute codes are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.tenant_id, NEW.facility_id, NEW.code_id, NEW.code_kind, NEW.code, NEW.label_en, NEW.label_fr, NEW.issuer_required, NEW.proposed_by, NEW.proposed_at, NEW.propose_reason, NEW.propose_command)
  IS DISTINCT FROM (OLD.tenant_id, OLD.facility_id, OLD.code_id, OLD.code_kind, OLD.code, OLD.label_en, OLD.label_fr, OLD.issuer_required, OLD.proposed_by, OLD.proposed_at, OLD.propose_reason, OLD.propose_command)
  THEN RAISE EXCEPTION 'attribute code content is immutable' USING ERRCODE = '42501'; END IF;
 IF NOT ((OLD.status = 'PROPOSED' AND NEW.status IN ('ACTIVE','REJECTED')) OR (OLD.status = 'ACTIVE' AND NEW.status = 'RETIRED'))
  THEN RAISE EXCEPTION 'illegal attribute code transition' USING ERRCODE = '23514'; END IF;
 IF OLD.status = 'ACTIVE' AND (NEW.decided_by, NEW.decided_at, NEW.decision_reason, NEW.decide_command) IS DISTINCT FROM (OLD.decided_by, OLD.decided_at, OLD.decision_reason, OLD.decide_command)
  THEN RAISE EXCEPTION 'attribute code decision is immutable' USING ERRCODE = '42501'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m01_attribute_code_guard BEFORE UPDATE OR DELETE ON patient_attribute_codes FOR EACH ROW EXECUTE FUNCTION m01_attribute_code_guard();

CREATE TABLE patient_identity_attributes (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 attribute_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 attribute_kind text NOT NULL CHECK (attribute_kind IN ('IDENTIFIER','CONTACT','ADDRESS','ALIAS')),
 code text CHECK (code IS NULL OR code ~ '^[A-Za-z0-9._:-]{1,120}$'),
 identifier_token bytea CHECK (identifier_token IS NULL OR octet_length(identifier_token) = 32),
 envelope_key_id text NOT NULL CHECK (envelope_key_id ~ '^[A-Za-z0-9._-]{1,80}$'),
 envelope bytea NOT NULL CHECK (octet_length(envelope) BETWEEN 29 AND 8192),
 status text NOT NULL CHECK (status IN ('ACTIVE','RETIRED')),
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL,
 retired_by uuid,
 retired_at timestamptz,
 retire_reason text,
 PRIMARY KEY (tenant_id, facility_id, attribute_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 CHECK ((attribute_kind = 'IDENTIFIER') = (identifier_token IS NOT NULL)),
 CHECK ((attribute_kind IN ('IDENTIFIER','CONTACT')) = (code IS NOT NULL)),
 CHECK ((status = 'RETIRED') = (retired_by IS NOT NULL))
);
CREATE INDEX patient_identity_attributes_patient_idx ON patient_identity_attributes(tenant_id, facility_id, patient_id, created_at);
CREATE UNIQUE INDEX patient_identity_attributes_identifier_uq ON patient_identity_attributes(tenant_id, facility_id, code, identifier_token) WHERE status = 'ACTIVE' AND identifier_token IS NOT NULL;
CREATE FUNCTION m01_identity_attribute_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'patient attributes are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.tenant_id, NEW.facility_id, NEW.attribute_id, NEW.patient_id, NEW.attribute_kind, NEW.code, NEW.identifier_token, NEW.envelope_key_id, NEW.envelope, NEW.created_by, NEW.created_at)
  IS DISTINCT FROM (OLD.tenant_id, OLD.facility_id, OLD.attribute_id, OLD.patient_id, OLD.attribute_kind, OLD.code, OLD.identifier_token, OLD.envelope_key_id, OLD.envelope, OLD.created_by, OLD.created_at)
  THEN RAISE EXCEPTION 'patient attribute content is immutable' USING ERRCODE = '42501'; END IF;
 IF NOT (OLD.status = 'ACTIVE' AND NEW.status = 'RETIRED') THEN RAISE EXCEPTION 'illegal attribute transition' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m01_identity_attribute_guard BEFORE UPDATE OR DELETE ON patient_identity_attributes FOR EACH ROW EXECUTE FUNCTION m01_identity_attribute_guard();

CREATE TABLE patient_attribute_events (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 event_id uuid NOT NULL,
 command_id uuid,
 patient_id uuid NOT NULL,
 attribute_id uuid,
 event_kind text NOT NULL CHECK (event_kind IN ('ADDED','RETIRED','READ')),
 actor_id uuid NOT NULL,
 reason_code text,
 fingerprint bytea CHECK (fingerprint IS NULL OR octet_length(fingerprint) = 32),
 recorded_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, event_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CHECK ((event_kind = 'READ') = (command_id IS NULL))
);
CREATE UNIQUE INDEX patient_attribute_events_command_uq ON patient_attribute_events(tenant_id, facility_id, command_id) WHERE command_id IS NOT NULL;

CREATE TABLE patient_search_audit (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 audit_id uuid NOT NULL,
 actor_id uuid NOT NULL,
 searched_at timestamptz NOT NULL,
 outcome text NOT NULL CHECK (outcome IN ('EXECUTED','DENIED','INVALID','RATE_LIMITED','NOT_CONFIGURED')),
 result_patient_ids uuid[] NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, audit_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE INDEX patient_search_audit_rate_idx ON patient_search_audit(tenant_id, facility_id, actor_id, searched_at DESC);
CREATE FUNCTION m01_append_only_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '42501'; END $f$;
CREATE TRIGGER m01_attribute_events_append_only BEFORE UPDATE OR DELETE ON patient_attribute_events FOR EACH ROW EXECUTE FUNCTION m01_append_only_guard();
CREATE TRIGGER m01_search_audit_append_only BEFORE UPDATE OR DELETE ON patient_search_audit FOR EACH ROW EXECUTE FUNCTION m01_append_only_guard();

ALTER TABLE patient_attribute_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_attribute_codes FORCE ROW LEVEL SECURITY;
ALTER TABLE patient_identity_attributes ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_identity_attributes FORCE ROW LEVEL SECURITY;
ALTER TABLE patient_attribute_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_attribute_events FORCE ROW LEVEL SECURITY;
ALTER TABLE patient_search_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_search_audit FORCE ROW LEVEL SECURITY;
REVOKE ALL ON patient_attribute_codes, patient_identity_attributes, patient_attribute_events, patient_search_audit FROM PUBLIC;
