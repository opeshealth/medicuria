-- MEDICURIA V023 - M01 patient identity lifecycle: superseded-demographics lineage, identity events (audit + command claim), maker-checker merge requests,
-- and a transition guard on patient_master_index. Additive only: no existing column, constraint or table of V001-V022 is changed.
-- Authority-free like V001-V022 (no GRANT / CREATE POLICY): the runtime policies and grants live in db/runtime-authority/R003.
-- Synthetic-fixture tested only; no Health ID / MPI integration, consent law or hospital approval is implied.

-- Every superseded demographic state is kept (the current state stays in patient_registration_demographics).
CREATE TABLE patient_demographic_history (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 revision bigint NOT NULL CHECK (revision > 0),
 legal_name text,
 date_of_birth date,
 estimated_age_years integer,
 birth_information_status text NOT NULL CHECK (birth_information_status IN ('KNOWN','ESTIMATED_AGE','UNKNOWN')),
 preferred_language text CHECK (preferred_language IN ('en','fr')),
 recorded_at timestamptz NOT NULL,
 superseded_at timestamptz NOT NULL,
 superseded_by uuid NOT NULL,
 change_kind text NOT NULL CHECK (change_kind IN ('UPDATE','CORRECTION')),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 PRIMARY KEY (tenant_id, patient_id, revision),
 FOREIGN KEY (tenant_id, patient_id, facility_id) REFERENCES patient_master_index(tenant_id, patient_id, home_facility_id)
);

-- One row per state-changing or governance identity command: it is both the immutable audit and the idempotency claim.
CREATE TABLE patient_identity_events (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 event_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 patient_revision bigint NOT NULL CHECK (patient_revision > 0),
 event_kind text NOT NULL CHECK (event_kind IN ('DEMOGRAPHICS_UPDATED','DEMOGRAPHICS_CORRECTED','IDENTITY_VERIFIED','MERGE_REQUESTED','MERGE_APPROVED','MERGE_REJECTED')),
 actor_id uuid NOT NULL,
 reason_code text CHECK (reason_code IS NULL OR reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 evidence_ref text CHECK (evidence_ref IS NULL OR evidence_ref ~ '^[A-Za-z0-9:._/-]{8,200}$'),
 related_patient_id uuid,
 recorded_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, event_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, patient_id, facility_id) REFERENCES patient_master_index(tenant_id, patient_id, home_facility_id),
 CHECK (event_kind NOT IN ('IDENTITY_VERIFIED','MERGE_REQUESTED') OR evidence_ref IS NOT NULL),
 CHECK ((event_kind IN ('MERGE_REQUESTED','MERGE_APPROVED','MERGE_REJECTED')) = (related_patient_id IS NOT NULL))
);
CREATE INDEX patient_identity_events_patient_idx ON patient_identity_events(tenant_id, patient_id, patient_revision, recorded_at);

-- A merge is never automatic: one person requests with evidence, a DIFFERENT person decides.
CREATE TABLE patient_merge_requests (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 request_id uuid NOT NULL,
 source_patient_id uuid NOT NULL,
 target_patient_id uuid NOT NULL,
 source_revision bigint NOT NULL CHECK (source_revision > 0),
 target_revision bigint NOT NULL CHECK (target_revision > 0),
 evidence_ref text NOT NULL CHECK (evidence_ref ~ '^[A-Za-z0-9:._/-]{8,200}$'),
 requested_by uuid NOT NULL,
 requested_at timestamptz NOT NULL,
 status text NOT NULL CHECK (status IN ('PENDING','APPROVED','REJECTED')),
 decided_by uuid,
 decided_at timestamptz,
 decision_reason text CHECK (decision_reason IS NULL OR decision_reason ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 PRIMARY KEY (tenant_id, facility_id, request_id),
 FOREIGN KEY (tenant_id, source_patient_id, facility_id) REFERENCES patient_master_index(tenant_id, patient_id, home_facility_id),
 FOREIGN KEY (tenant_id, target_patient_id, facility_id) REFERENCES patient_master_index(tenant_id, patient_id, home_facility_id),
 CHECK (source_patient_id <> target_patient_id),
 CHECK ((status = 'PENDING') = (decided_by IS NULL AND decided_at IS NULL AND decision_reason IS NULL)),
 CHECK (decided_by IS NULL OR decided_by <> requested_by)
);
CREATE UNIQUE INDEX patient_merge_one_pending_per_source ON patient_merge_requests(tenant_id, source_patient_id) WHERE status = 'PENDING';

ALTER TABLE patient_demographic_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_demographic_history FORCE ROW LEVEL SECURITY;
ALTER TABLE patient_identity_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_identity_events FORCE ROW LEVEL SECURITY;
ALTER TABLE patient_merge_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_merge_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON patient_demographic_history, patient_identity_events, patient_merge_requests FROM PUBLIC;

-- Identity lifecycle guard, enforced by the database whatever the caller: keys are immutable, revisions advance by exactly one,
-- MERGED is terminal, VERIFIED never downgrades, VERIFIED needs a recorded verification event, MERGED needs an APPROVED merge request.
CREATE FUNCTION patient_master_index_transition_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NEW.tenant_id <> OLD.tenant_id OR NEW.patient_id <> OLD.patient_id OR NEW.home_facility_id <> OLD.home_facility_id THEN
  RAISE EXCEPTION 'patient identity keys are immutable' USING ERRCODE = '23514';
 END IF;
 IF NEW.revision <> OLD.revision + 1 THEN
  RAISE EXCEPTION 'patient revision must advance by exactly one' USING ERRCODE = '23514';
 END IF;
 IF OLD.identity_status = 'MERGED' THEN
  RAISE EXCEPTION 'a merged patient is terminal' USING ERRCODE = '23514';
 END IF;
 IF OLD.identity_status = 'VERIFIED' AND NEW.identity_status = 'PROVISIONAL' THEN
  RAISE EXCEPTION 'a verified identity cannot be downgraded' USING ERRCODE = '23514';
 END IF;
 IF NEW.identity_status = 'VERIFIED' AND OLD.identity_status = 'PROVISIONAL' AND NOT EXISTS (
   SELECT 1 FROM patient_identity_events e WHERE e.tenant_id = OLD.tenant_id AND e.patient_id = OLD.patient_id
    AND e.event_kind = 'IDENTITY_VERIFIED' AND e.patient_revision = NEW.revision) THEN
  RAISE EXCEPTION 'verification requires a recorded verification event' USING ERRCODE = '23514';
 END IF;
 IF NEW.identity_status = 'MERGED' AND NOT EXISTS (
   SELECT 1 FROM patient_merge_requests m WHERE m.tenant_id = OLD.tenant_id AND m.source_patient_id = OLD.patient_id
    AND m.target_patient_id = NEW.merged_into_patient_id AND m.status = 'APPROVED') THEN
  RAISE EXCEPTION 'a merge requires an approved merge request' USING ERRCODE = '23514';
 END IF;
 IF NEW.identity_status <> 'MERGED' AND NEW.merged_into_patient_id IS NOT NULL THEN
  RAISE EXCEPTION 'merged_into only for merged patients' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER patient_master_index_transition_guard BEFORE UPDATE ON patient_master_index
 FOR EACH ROW EXECUTE FUNCTION patient_master_index_transition_guard();
