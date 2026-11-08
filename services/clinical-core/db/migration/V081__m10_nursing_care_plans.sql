-- SYNQORIA V081 - M10 nursing care plans (FHIR R4 CarePlan shape), GATED BUILD (Issue #71). Additive, authority-free (R081 holds grants/policies).
-- Lifecycle on the header: DRAFT -> ACTIVE -> REVISED (a revision awaits independent review) -> ACTIVE ... -> COMPLETED | CANCELLED.
-- Content lives ONLY in append-only revisions (jsonb, bounded, digest-stamped). The system authors no needs, goals or interventions and ships
-- no vocabulary: codings are system+code+display REFERENCES (meaning is the M30 terminology service). Synthetic-fixture tested only.

CREATE TABLE nursing_care_plans (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 plan_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 status text NOT NULL CHECK (status IN ('DRAFT','ACTIVE','REVISED','COMPLETED','CANCELLED')),
 latest_revision integer NOT NULL CHECK (latest_revision >= 1),
 approved_revision integer CHECK (approved_revision IS NULL OR approved_revision >= 1),
 version bigint NOT NULL DEFAULT 1 CHECK (version >= 1),
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL,
 closed_by uuid,
 closed_at timestamptz,
 close_reason_code text CHECK (close_reason_code IS NULL OR close_reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 close_command_id uuid,
 PRIMARY KEY (tenant_id, facility_id, plan_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, close_command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CHECK ((status IN ('COMPLETED','CANCELLED')) = (closed_by IS NOT NULL AND closed_at IS NOT NULL AND close_reason_code IS NOT NULL)),
 CHECK (status IN ('DRAFT','CANCELLED') OR approved_revision IS NOT NULL),
 CHECK (status <> 'DRAFT' OR approved_revision IS NULL),
 CHECK (approved_revision IS NULL OR approved_revision <= latest_revision)
);
CREATE INDEX nursing_care_plans_patient_idx ON nursing_care_plans(tenant_id, facility_id, patient_id, status);
CREATE INDEX nursing_care_plans_encounter_idx ON nursing_care_plans(tenant_id, facility_id, encounter_id, status);
ALTER TABLE nursing_care_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE nursing_care_plans FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nursing_care_plans FROM PUBLIC;

CREATE TABLE nursing_care_plan_revisions (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 plan_id uuid NOT NULL,
 revision_no integer NOT NULL CHECK (revision_no >= 1),
 command_id uuid NOT NULL,
 is_initial boolean NOT NULL,
 content jsonb NOT NULL CHECK (jsonb_typeof(content) = 'object' AND pg_column_size(content) <= 65536),
 content_digest text NOT NULL CHECK (content_digest ~ '^[0-9a-f]{64}$'),
 status text NOT NULL CHECK (status IN ('PROPOSED','APPROVED','REJECTED','SUPERSEDED')),
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL,
 decided_by uuid,
 decided_at timestamptz,
 decision_reason_code text CHECK (decision_reason_code IS NULL OR decision_reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 decision_command_id uuid,
 decision_authorization_ref text CHECK (decision_authorization_ref IS NULL OR length(btrim(decision_authorization_ref)) BETWEEN 3 AND 128),
 superseded_at timestamptz,
 PRIMARY KEY (tenant_id, facility_id, plan_id, revision_no),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, decision_command_id),
 FOREIGN KEY (tenant_id, facility_id, plan_id) REFERENCES nursing_care_plans(tenant_id, facility_id, plan_id),
 CHECK (status = 'SUPERSEDED' OR ((status IN ('APPROVED','REJECTED')) = (decided_by IS NOT NULL AND decided_at IS NOT NULL AND decision_authorization_ref IS NOT NULL))),
 CHECK (status <> 'REJECTED' OR decision_reason_code IS NOT NULL),
 CHECK ((status = 'SUPERSEDED') = (superseded_at IS NOT NULL)),
 -- maker-checker in the database: only the first publication of a plan (made while it was a draft) may be approved by its own author
 CHECK (decided_by IS NULL OR decided_by <> proposed_by OR is_initial)
);
CREATE UNIQUE INDEX nursing_plan_one_pending ON nursing_care_plan_revisions(tenant_id, facility_id, plan_id) WHERE status = 'PROPOSED';
CREATE UNIQUE INDEX nursing_plan_one_approved ON nursing_care_plan_revisions(tenant_id, facility_id, plan_id) WHERE status = 'APPROVED';
ALTER TABLE nursing_care_plan_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE nursing_care_plan_revisions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nursing_care_plan_revisions FROM PUBLIC;

-- Revision content is immutable and never deleted; status moves PROPOSED -> APPROVED|REJECTED|SUPERSEDED and APPROVED -> SUPERSEDED only.
CREATE FUNCTION nursing_care_plan_revisions_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'care plan revisions are never deleted' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.plan_id,NEW.revision_no,NEW.command_id,NEW.is_initial,NEW.content,NEW.content_digest,NEW.authorization_ref,NEW.proposed_by,NEW.proposed_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.plan_id,OLD.revision_no,OLD.command_id,OLD.is_initial,OLD.content,OLD.content_digest,OLD.authorization_ref,OLD.proposed_by,OLD.proposed_at) THEN
  RAISE EXCEPTION 'revision content is immutable; propose a new revision' USING ERRCODE = '23514';
 END IF;
 IF NOT ((OLD.status = 'PROPOSED' AND NEW.status IN ('APPROVED','REJECTED','SUPERSEDED')) OR (OLD.status = 'APPROVED' AND NEW.status = 'SUPERSEDED')) THEN
  RAISE EXCEPTION 'invalid revision transition % -> %', OLD.status, NEW.status USING ERRCODE = '23514';
 END IF;
 IF OLD.status = 'APPROVED' AND ROW(NEW.decided_by,NEW.decided_at,NEW.decision_reason_code,NEW.decision_command_id,NEW.decision_authorization_ref) IS DISTINCT FROM ROW(OLD.decided_by,OLD.decided_at,OLD.decision_reason_code,OLD.decision_command_id,OLD.decision_authorization_ref) THEN
  RAISE EXCEPTION 'the approval is final' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER nursing_care_plan_revisions_guard BEFORE UPDATE OR DELETE ON nursing_care_plan_revisions FOR EACH ROW EXECUTE FUNCTION nursing_care_plan_revisions_guard();

-- Header: identity is immutable, the version moves by exactly one, and only legal lifecycle edges exist.
CREATE FUNCTION nursing_care_plans_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'care plans are never deleted' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.plan_id,NEW.command_id,NEW.patient_id,NEW.encounter_id,NEW.authorization_ref,NEW.created_by,NEW.created_at)
    IS DISTINCT FROM ROW(OLD.tenant_id,OLD.facility_id,OLD.plan_id,OLD.command_id,OLD.patient_id,OLD.encounter_id,OLD.authorization_ref,OLD.created_by,OLD.created_at) THEN
  RAISE EXCEPTION 'care plan identity is immutable' USING ERRCODE = '23514';
 END IF;
 IF OLD.status IN ('COMPLETED','CANCELLED') THEN RAISE EXCEPTION 'a closed care plan is final' USING ERRCODE = '23514'; END IF;
 IF NEW.version <> OLD.version + 1 THEN RAISE EXCEPTION 'optimistic version must advance by one' USING ERRCODE = '23514'; END IF;
 IF NEW.latest_revision < OLD.latest_revision THEN RAISE EXCEPTION 'revisions only grow' USING ERRCODE = '23514'; END IF;
 IF NOT ((OLD.status = 'DRAFT' AND NEW.status IN ('DRAFT','ACTIVE','CANCELLED'))
      OR (OLD.status = 'ACTIVE' AND NEW.status IN ('REVISED','COMPLETED','CANCELLED'))
      OR (OLD.status = 'REVISED' AND NEW.status IN ('ACTIVE','CANCELLED'))) THEN
  RAISE EXCEPTION 'invalid care plan transition % -> %', OLD.status, NEW.status USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER nursing_care_plans_guard BEFORE UPDATE OR DELETE ON nursing_care_plans FOR EACH ROW EXECUTE FUNCTION nursing_care_plans_guard();
