-- MEDICURIA V050 - M06 observation governance: versioned reference-range / plausibility / critical / staleness POLICY storage with maker-checker
-- reviewed activation, and a quarantine store for untrusted measurements. Additive and authority-free like V001-V026 (grants and policies live
-- in db/runtime-authority/R050).
--
-- NO DEFAULT THRESHOLDS: this migration inserts no row. Every bound is entered by a clinician-governed proposal that cites its source
-- (source_ref) and is activated by a DIFFERENT person. Until a policy is ACTIVE for a code/unit nothing is evaluated against it; the system
-- never invents a range. No clinical code list is embedded here; terminology meaning belongs to the M30 service.

CREATE TABLE observation_policy_versions (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 policy_id uuid NOT NULL,
 command_id uuid NOT NULL,
 policy_kind text NOT NULL CHECK (policy_kind IN ('REFERENCE_RANGE','PLAUSIBILITY','CRITICAL','STALENESS')),
 observation_code text NOT NULL CHECK (length(btrim(observation_code)) BETWEEN 1 AND 128 AND observation_code = btrim(observation_code)),
 unit text NOT NULL CHECK (length(btrim(unit)) BETWEEN 1 AND 64 AND unit = btrim(unit)),
 version integer NOT NULL CHECK (version >= 1),
 lower_bound numeric,
 upper_bound numeric,
 max_age_seconds integer CHECK (max_age_seconds IS NULL OR max_age_seconds > 0),
 max_future_skew_seconds integer CHECK (max_future_skew_seconds IS NULL OR max_future_skew_seconds >= 0),
 source_ref text NOT NULL CHECK (length(btrim(source_ref)) BETWEEN 3 AND 300),
 population_note text CHECK (population_note IS NULL OR length(btrim(population_note)) BETWEEN 1 AND 200),
 status text NOT NULL CHECK (status IN ('PROPOSED','ACTIVE','REJECTED','RETIRED')),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL,
 reviewed_by uuid,
 reviewed_at timestamptz,
 review_note text CHECK (review_note IS NULL OR length(btrim(review_note)) BETWEEN 1 AND 300),
 retired_by uuid,
 retired_at timestamptz,
 PRIMARY KEY (tenant_id, facility_id, policy_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, policy_kind, observation_code, unit, version),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 -- shape per kind: staleness carries ages only, every other kind carries at least one bound
 CHECK ((policy_kind = 'STALENESS') = (max_age_seconds IS NOT NULL AND max_future_skew_seconds IS NOT NULL)),
 CHECK (policy_kind <> 'STALENESS' OR (lower_bound IS NULL AND upper_bound IS NULL)),
 CHECK (policy_kind = 'STALENESS' OR (lower_bound IS NOT NULL OR upper_bound IS NOT NULL)),
 CHECK (lower_bound IS NULL OR upper_bound IS NULL OR lower_bound <= upper_bound),
 -- maker-checker: a reviewed policy was reviewed by a different person than its proposer
 CHECK ((status = 'PROPOSED') = (reviewed_by IS NULL AND reviewed_at IS NULL)),
 CHECK (reviewed_by IS NULL OR reviewed_by <> proposed_by),
 CHECK (review_note IS NOT NULL OR status <> 'REJECTED'),
 CHECK ((status = 'RETIRED') = (retired_by IS NOT NULL AND retired_at IS NOT NULL))
);
CREATE UNIQUE INDEX observation_policy_one_active ON observation_policy_versions(tenant_id, facility_id, policy_kind, observation_code, unit) WHERE status = 'ACTIVE';
CREATE UNIQUE INDEX observation_policy_one_proposed ON observation_policy_versions(tenant_id, facility_id, policy_kind, observation_code, unit) WHERE status = 'PROPOSED';
CREATE INDEX observation_policy_lookup_idx ON observation_policy_versions(tenant_id, facility_id, observation_code, unit, status);
ALTER TABLE observation_policy_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE observation_policy_versions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON observation_policy_versions FROM PUBLIC;

-- Content is immutable. Only PROPOSED -> ACTIVE | REJECTED and ACTIVE -> RETIRED, and only the review / retirement columns change. Never deleted.
CREATE FUNCTION observation_policy_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'observation policies are never deleted' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.policy_id,NEW.command_id,NEW.policy_kind,NEW.observation_code,NEW.unit,NEW.version,NEW.lower_bound,NEW.upper_bound,NEW.max_age_seconds,NEW.max_future_skew_seconds,NEW.source_ref,NEW.population_note,NEW.proposed_by,NEW.proposed_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.policy_id,OLD.command_id,OLD.policy_kind,OLD.observation_code,OLD.unit,OLD.version,OLD.lower_bound,OLD.upper_bound,OLD.max_age_seconds,OLD.max_future_skew_seconds,OLD.source_ref,OLD.population_note,OLD.proposed_by,OLD.proposed_at) THEN
  RAISE EXCEPTION 'policy content is immutable; propose a new version' USING ERRCODE = '23514';
 END IF;
 IF NOT ((OLD.status = 'PROPOSED' AND NEW.status IN ('ACTIVE','REJECTED')) OR (OLD.status = 'ACTIVE' AND NEW.status = 'RETIRED')) THEN
  RAISE EXCEPTION 'invalid policy transition % -> %', OLD.status, NEW.status USING ERRCODE = '23514';
 END IF;
 IF OLD.status = 'ACTIVE' AND ROW(NEW.reviewed_by,NEW.reviewed_at,NEW.review_note) IS DISTINCT FROM ROW(OLD.reviewed_by,OLD.reviewed_at,OLD.review_note) THEN
  RAISE EXCEPTION 'the activation review is final' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER observation_policy_guard BEFORE UPDATE OR DELETE ON observation_policy_versions FOR EACH ROW EXECUTE FUNCTION observation_policy_guard();

-- Quarantine of untrusted measurements. The measured VALUE is never stored in clear: the caller supplies an envelope-sealed payload
-- (LongitudinalEnvelopeCrypto) and only its digest, the code, the unit and a machine reason are queryable.
CREATE TABLE observation_quarantine (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 quarantine_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 operation text NOT NULL CHECK (operation ~ '^observation\.[a-z_]{2,60}$'),
 observation_code text NOT NULL CHECK (length(btrim(observation_code)) BETWEEN 1 AND 128),
 unit text CHECK (unit IS NULL OR length(btrim(unit)) BETWEEN 1 AND 64),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 policy_id uuid,
 payload_digest text NOT NULL CHECK (payload_digest ~ '^[0-9a-f]{64}$'),
 sealed_payload bytea NOT NULL CHECK (octet_length(sealed_payload) BETWEEN 1 AND 65536),
 status text NOT NULL CHECK (status IN ('QUARANTINED','RELEASED','DISCARDED')),
 quarantined_by uuid NOT NULL,
 quarantined_at timestamptz NOT NULL,
 resolved_by uuid,
 resolved_at timestamptz,
 resolution_code text CHECK (resolution_code IS NULL OR resolution_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 PRIMARY KEY (tenant_id, facility_id, quarantine_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 FOREIGN KEY (tenant_id, facility_id, policy_id) REFERENCES observation_policy_versions(tenant_id, facility_id, policy_id),
 CHECK ((status = 'QUARANTINED') = (resolved_by IS NULL AND resolved_at IS NULL AND resolution_code IS NULL)),
 CHECK (resolved_by IS NULL OR resolved_by <> quarantined_by)
);
CREATE INDEX observation_quarantine_open_idx ON observation_quarantine(tenant_id, facility_id, quarantined_at, quarantine_id) WHERE status = 'QUARANTINED';
CREATE INDEX observation_quarantine_patient_idx ON observation_quarantine(tenant_id, patient_id, quarantined_at);
ALTER TABLE observation_quarantine ENABLE ROW LEVEL SECURITY;
ALTER TABLE observation_quarantine FORCE ROW LEVEL SECURITY;
REVOKE ALL ON observation_quarantine FROM PUBLIC;

-- Content is immutable. Only the single resolution QUARANTINED -> RELEASED | DISCARDED, by a different person. Never deleted.
CREATE FUNCTION observation_quarantine_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'quarantined measurements are never deleted' USING ERRCODE = '23514'; END IF;
 IF OLD.status <> 'QUARANTINED' THEN RAISE EXCEPTION 'a resolved quarantine is final' USING ERRCODE = '23514'; END IF;
 IF NEW.status = 'QUARANTINED' OR
    ROW(NEW.tenant_id,NEW.facility_id,NEW.quarantine_id,NEW.command_id,NEW.patient_id,NEW.encounter_id,NEW.operation,NEW.observation_code,NEW.unit,NEW.reason_code,NEW.policy_id,NEW.payload_digest,NEW.sealed_payload,NEW.quarantined_by,NEW.quarantined_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.quarantine_id,OLD.command_id,OLD.patient_id,OLD.encounter_id,OLD.operation,OLD.observation_code,OLD.unit,OLD.reason_code,OLD.policy_id,OLD.payload_digest,OLD.sealed_payload,OLD.quarantined_by,OLD.quarantined_at) THEN
  RAISE EXCEPTION 'quarantine content is immutable' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER observation_quarantine_guard BEFORE UPDATE OR DELETE ON observation_quarantine FOR EACH ROW EXECUTE FUNCTION observation_quarantine_guard();
