-- MEDICURIA V051 - PLATFORM patient_safety_state (architecture v2.1 sections 7 and 22.1; hazards H03, H04; test R01). [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
-- One shared safety row per (tenant, patient), the versioned rule-input registry, the append-only revision log, the current per-input state used by the
-- snapshot reader, and a hash-chained command audit. M07/M08/M09/M13 consume this through org.medicuria.safety.PatientSafetyState; none keeps a private
-- safety store. NO clinical content is authored here: the registry, freshness rules and every other governed configuration ship EMPTY, and a module that
-- finds its configuration empty refuses to act (never "no rule = allow").
-- Additive; authority-free (GRANT / CREATE POLICY live in db/runtime-authority/R051). Standards: HL7 FHIR R4 (state vocabulary left to modules), ISO 14971 hazard linkage.

CREATE TABLE patient_safety_state (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 safety_revision bigint NOT NULL CHECK (safety_revision >= 1),
 created_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
 last_writer_module text CHECK (last_writer_module IS NULL OR last_writer_module ~ '^M[0-9]{2}$'),
 last_writer_command_id uuid,
 PRIMARY KEY (tenant_id, patient_id),
 FOREIGN KEY (tenant_id, patient_id, facility_id) REFERENCES patient_master_index(tenant_id, patient_id, home_facility_id),
 CHECK ((last_writer_module IS NULL) = (last_writer_command_id IS NULL)),
 CHECK ((safety_revision = 1) = (last_writer_module IS NULL))
);
ALTER TABLE patient_safety_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_safety_state FORCE ROW LEVEL SECURITY;
REVOKE ALL ON patient_safety_state FROM PUBLIC;

-- Append-only log: which command produced which revision, against which registry version and inputs.
CREATE TABLE safety_revision_log (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 safety_revision bigint NOT NULL CHECK (safety_revision >= 2),
 writer_module text NOT NULL CHECK (writer_module ~ '^M[0-9]{2}$'),
 command_id uuid NOT NULL,
 actor_id uuid NOT NULL,
 entity_type text NOT NULL CHECK (entity_type ~ '^[a-z][a-z0-9_]{2,63}$'),
 entity_id uuid NOT NULL,
 entity_version bigint NOT NULL CHECK (entity_version >= 1),
 registry_version integer NOT NULL CHECK (registry_version >= 1),
 registry_input_ids text[] NOT NULL CHECK (cardinality(registry_input_ids) BETWEEN 1 AND 32),
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 outbox_event_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
 PRIMARY KEY (tenant_id, patient_id, safety_revision),
 UNIQUE (tenant_id, patient_id, writer_module, command_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_safety_state(tenant_id, patient_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
ALTER TABLE safety_revision_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE safety_revision_log FORCE ROW LEVEL SECURITY;
REVOKE ALL ON safety_revision_log FROM PUBLIC;

-- Current state of each registered input for each patient. The snapshot reader reports registry inputs with no row (or an unassessed state) as MISSING.
CREATE TABLE safety_input_state (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 input_id text NOT NULL CHECK (input_id ~ '^[a-z][a-z0-9_.]{2,63}$'),
 entity_type text NOT NULL CHECK (entity_type ~ '^[a-z][a-z0-9_]{2,63}$'),
 entity_id uuid NOT NULL,
 entity_version bigint NOT NULL CHECK (entity_version >= 1),
 state text NOT NULL CHECK (state ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 source text NOT NULL CHECK (length(btrim(source)) BETWEEN 1 AND 128),
 recorded_at timestamptz NOT NULL,
 effective_at timestamptz NOT NULL,
 registry_version integer NOT NULL CHECK (registry_version >= 1),
 safety_revision bigint NOT NULL CHECK (safety_revision >= 2),
 writer_module text NOT NULL CHECK (writer_module ~ '^M[0-9]{2}$'),
 PRIMARY KEY (tenant_id, patient_id, input_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_safety_state(tenant_id, patient_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id)
);
ALTER TABLE safety_input_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE safety_input_state FORCE ROW LEVEL SECURITY;
REVOKE ALL ON safety_input_state FROM PUBLIC;

-- Hash-chained command audit (one chain per tenant+facility+patient: the chain must be computable under the facility row policy). Refusals are audited too, in an independent transaction.
CREATE TABLE safety_command_audit (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 audit_seq bigint GENERATED ALWAYS AS IDENTITY,
 audit_id uuid NOT NULL,
 patient_id uuid,   -- NULL: a refusal about a patient that does not exist in scope; the probed identifier is deliberately not stored
 module text NOT NULL CHECK (module ~ '^M[0-9]{2}$|^PLATFORM$'),
 operation text NOT NULL CHECK (operation ~ '^[a-z][a-z0-9_.:\-]{2,63}$'),
 actor_id uuid NOT NULL,
 command_id uuid,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 outcome text NOT NULL CHECK (outcome IN ('OK','REFUSED')),
 detail_code text CHECK (detail_code IS NULL OR detail_code ~ '^[a-z][a-z0-9_]{2,63}$'),
 occurred_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
 prev_hash text NOT NULL,
 entry_hash text NOT NULL,
 PRIMARY KEY (tenant_id, audit_id),
 UNIQUE (audit_seq),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id)
);
CREATE INDEX safety_command_audit_chain ON safety_command_audit (tenant_id, facility_id, patient_id, audit_seq);
ALTER TABLE safety_command_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE safety_command_audit FORCE ROW LEVEL SECURITY;
REVOKE ALL ON safety_command_audit FROM PUBLIC;

-- Governed configuration: reviewed, versioned, maker-checker, immutable once ACTIVE. EMPTY by default. Kinds are listed here; their payload schemas are
-- validated by the Java writers (org.medicuria.safety.SafetyGovernedConfig) and consumed fail-closed.
CREATE TABLE safety_governed_config (
 tenant_id uuid NOT NULL,
 config_kind text NOT NULL CHECK (config_kind IN ('SAFETY_INPUT_REGISTRY','SAFETY_FRESHNESS_RULES','M07_TERMINOLOGY_BINDINGS','M07_FEED_POLICY','M07_FEED_CODE_MAP')),
 config_version integer NOT NULL CHECK (config_version >= 1),
 status text NOT NULL CHECK (status IN ('DRAFT','ACTIVE','RETIRED')),
 payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
 evidence_ref text NOT NULL CHECK (evidence_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL,
 approved_by uuid,
 approved_at timestamptz,
 retired_at timestamptz,
 PRIMARY KEY (tenant_id, config_kind, config_version),
 FOREIGN KEY (tenant_id) REFERENCES hospital_tenants(tenant_id),
 CHECK ((status = 'DRAFT') = (approved_by IS NULL AND approved_at IS NULL)),
 CHECK (approved_by IS NULL OR approved_by <> proposed_by),
 CHECK ((status = 'RETIRED') = (retired_at IS NOT NULL))
);
CREATE UNIQUE INDEX safety_governed_config_one_active ON safety_governed_config (tenant_id, config_kind) WHERE status = 'ACTIVE';
ALTER TABLE safety_governed_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE safety_governed_config FORCE ROW LEVEL SECURITY;
REVOKE ALL ON safety_governed_config FROM PUBLIC;

-- ---------------------------------------------------------------------------------------------------------------- guards

CREATE FUNCTION patient_safety_state_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'a patient safety row is never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.safety_revision <> 1 OR NEW.last_writer_module IS NOT NULL THEN
   RAISE EXCEPTION 'a patient safety row starts at revision 1 with no writer' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
 END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.patient_id,NEW.created_at) IS DISTINCT FROM ROW(OLD.tenant_id,OLD.facility_id,OLD.patient_id,OLD.created_at) THEN
  RAISE EXCEPTION 'patient safety identity columns are immutable' USING ERRCODE = '23514';
 END IF;
 IF NEW.safety_revision <> OLD.safety_revision + 1 THEN
  RAISE EXCEPTION 'safety_revision advances by exactly 1' USING ERRCODE = '23514';
 END IF;
 NEW.updated_at := transaction_timestamp();
 RETURN NEW;
END
$guard$;
CREATE TRIGGER patient_safety_state_guard BEFORE INSERT OR UPDATE OR DELETE ON patient_safety_state FOR EACH ROW EXECUTE FUNCTION patient_safety_state_guard();

-- A revision cannot advance without its log row (checked at commit): no silent bump, no log without a bump.
CREATE FUNCTION patient_safety_state_log_check() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM safety_revision_log l WHERE l.tenant_id = NEW.tenant_id AND l.patient_id = NEW.patient_id AND l.safety_revision = NEW.safety_revision
                AND l.writer_module = NEW.last_writer_module AND l.command_id = NEW.last_writer_command_id) THEN
  RAISE EXCEPTION 'every safety revision needs its revision-log row' USING ERRCODE = '23514';
 END IF;
 RETURN NULL;
END
$guard$;
CREATE CONSTRAINT TRIGGER patient_safety_state_log_check AFTER UPDATE ON patient_safety_state DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION patient_safety_state_log_check();

-- Log rows are append-only and must name only inputs of an ACTIVE registry version (rule inputs absent from the registry cannot advance a revision).
CREATE FUNCTION safety_revision_log_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE i text;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'the safety revision log is append-only' USING ERRCODE = '23514'; END IF;
 IF NOT EXISTS (SELECT 1 FROM patient_safety_state s WHERE s.tenant_id = NEW.tenant_id AND s.patient_id = NEW.patient_id AND s.safety_revision = NEW.safety_revision
                AND s.last_writer_module = NEW.writer_module AND s.last_writer_command_id = NEW.command_id) THEN
  RAISE EXCEPTION 'a revision-log row is only written together with the revision it describes' USING ERRCODE = '23514';
 END IF;
 FOREACH i IN ARRAY NEW.registry_input_ids LOOP
  IF NOT EXISTS (SELECT 1 FROM safety_governed_config g WHERE g.tenant_id = NEW.tenant_id AND g.config_kind = 'SAFETY_INPUT_REGISTRY'
                 AND g.config_version = NEW.registry_version AND g.status = 'ACTIVE'
                 AND g.payload -> 'inputs' @> jsonb_build_array(jsonb_build_object('inputId', i, 'sourceModule', NEW.writer_module))) THEN
   RAISE EXCEPTION 'input % is not registered for module % in the active registry version', i, NEW.writer_module USING ERRCODE = '23514';
  END IF;
 END LOOP;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER safety_revision_log_guard BEFORE INSERT OR UPDATE OR DELETE ON safety_revision_log FOR EACH ROW EXECUTE FUNCTION safety_revision_log_guard();

CREATE FUNCTION safety_input_state_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'input state is never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'UPDATE' THEN
  IF NEW.safety_revision <= OLD.safety_revision THEN RAISE EXCEPTION 'input state only moves forward' USING ERRCODE = '23514'; END IF;
  IF NEW.entity_id = OLD.entity_id AND NEW.entity_version < OLD.entity_version THEN RAISE EXCEPTION 'entity version must not decrease' USING ERRCODE = '23514'; END IF;
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER safety_input_state_guard BEFORE UPDATE OR DELETE ON safety_input_state FOR EACH ROW EXECUTE FUNCTION safety_input_state_guard();

-- Hash chain: serialised per patient by a transaction-scoped advisory lock taken only for the insert; the writer cannot choose the hashes.
CREATE FUNCTION safety_command_audit_chain() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE prev text;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'the safety audit is append-only' USING ERRCODE = '23514'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tenant_id::text || ':' || NEW.facility_id::text || ':' || COALESCE(NEW.patient_id::text, '-'), 51));
 SELECT a.entry_hash INTO prev FROM safety_command_audit a WHERE a.tenant_id = NEW.tenant_id AND a.facility_id = NEW.facility_id AND a.patient_id IS NOT DISTINCT FROM NEW.patient_id ORDER BY a.audit_seq DESC LIMIT 1;
 NEW.prev_hash := COALESCE(prev, repeat('0', 64));
 NEW.entry_hash := encode(sha256(convert_to(concat_ws('|', NEW.prev_hash, NEW.tenant_id, NEW.facility_id, NEW.audit_id, COALESCE(NEW.patient_id::text, '-'), NEW.module, NEW.operation, NEW.actor_id,
   COALESCE(NEW.command_id::text, '-'), NEW.authorization_ref, NEW.outcome, COALESCE(NEW.detail_code, '-'), extract(epoch from NEW.occurred_at)::text), 'UTF8')), 'hex');
 RETURN NEW;
END
$guard$;
CREATE TRIGGER safety_command_audit_chain BEFORE INSERT OR UPDATE OR DELETE ON safety_command_audit FOR EACH ROW EXECUTE FUNCTION safety_command_audit_chain();

-- Verification helper for evidence (read-only): recomputes the chain of one patient in one facility and returns the first broken audit_seq, or NULL when intact.
CREATE FUNCTION safety_command_audit_first_break(p_tenant uuid, p_facility uuid, p_patient uuid) RETURNS bigint LANGUAGE plpgsql STABLE AS $v$
DECLARE r record; prev text := repeat('0', 64); expect text;
BEGIN
 FOR r IN SELECT * FROM safety_command_audit WHERE tenant_id = p_tenant AND facility_id = p_facility AND patient_id IS NOT DISTINCT FROM p_patient ORDER BY audit_seq LOOP
  expect := encode(sha256(convert_to(concat_ws('|', prev, r.tenant_id, r.facility_id, r.audit_id, COALESCE(r.patient_id::text, '-'), r.module, r.operation, r.actor_id,
   COALESCE(r.command_id::text, '-'), r.authorization_ref, r.outcome, COALESCE(r.detail_code, '-'), extract(epoch from r.occurred_at)::text), 'UTF8')), 'hex');
  IF r.prev_hash <> prev OR r.entry_hash <> expect THEN RETURN r.audit_seq; END IF;
  prev := r.entry_hash;
 END LOOP;
 RETURN NULL;
END
$v$;

-- Governed configuration: DRAFT may be edited; DRAFT -> ACTIVE needs a different approver (maker-checker enforced here, not only in the service);
-- ACTIVE content is immutable and can only be RETIRED; RETIRED is final; nothing is deleted.
CREATE FUNCTION safety_governed_config_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'governed configuration is never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.status <> 'DRAFT' THEN RAISE EXCEPTION 'governed configuration starts as DRAFT' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 IF ROW(NEW.tenant_id,NEW.config_kind,NEW.config_version,NEW.proposed_by,NEW.proposed_at) IS DISTINCT FROM ROW(OLD.tenant_id,OLD.config_kind,OLD.config_version,OLD.proposed_by,OLD.proposed_at) THEN
  RAISE EXCEPTION 'configuration identity and proposer are immutable' USING ERRCODE = '23514';
 END IF;
 IF OLD.status = 'RETIRED' THEN RAISE EXCEPTION 'a retired configuration is final' USING ERRCODE = '23514'; END IF;
 IF OLD.status = 'ACTIVE' THEN
  IF NEW.status <> 'RETIRED' OR ROW(NEW.payload,NEW.evidence_ref,NEW.authorization_ref,NEW.approved_by,NEW.approved_at) IS DISTINCT FROM ROW(OLD.payload,OLD.evidence_ref,OLD.authorization_ref,OLD.approved_by,OLD.approved_at) THEN
   RAISE EXCEPTION 'an active configuration is immutable; retire it and propose a new version' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
 END IF;
 -- OLD is DRAFT
 IF NEW.status = 'RETIRED' THEN RAISE EXCEPTION 'retire only an active configuration' USING ERRCODE = '23514'; END IF;
 IF NEW.status = 'ACTIVE' AND (NEW.approved_by IS NULL OR NEW.approved_by = NEW.proposed_by OR NEW.payload = '{}'::jsonb) THEN
  RAISE EXCEPTION 'activation needs a non-empty payload and a checker other than the maker' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER safety_governed_config_guard BEFORE INSERT OR UPDATE OR DELETE ON safety_governed_config FOR EACH ROW EXECUTE FUNCTION safety_governed_config_guard();
