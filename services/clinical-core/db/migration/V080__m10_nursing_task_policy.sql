-- MEDICURIA V080 - M10 nursing: governed TASK POLICY store (GATED BUILD, Issue #71; disabled by default in the application layer).
-- Additive and authority-free like V001-V050 (grants and policies live in db/runtime-authority/R080).
--
-- NO CLINICAL CONTENT IS SHIPPED: this migration inserts no row. Due/overdue grace, criticality, escalation delay and the
-- "needs independent verification" mark are entered per task category (a terminology REFERENCE: system + code, meaning belongs to M30) by a
-- proposal that cites its source (source_ref) and is activated by a DIFFERENT person (maker-checker, enforced here as well as in the service).
-- Until a policy is ACTIVE for a category no task of that category can be created: an empty store means REFUSE, never "no rule = allow".
-- Content is immutable once active; a change is a new version.

CREATE TABLE nursing_task_policies (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 policy_id uuid NOT NULL,
 command_id uuid NOT NULL,
 category_system text NOT NULL CHECK (category_system ~ '^(https?://[A-Za-z0-9./_#-]{3,180}|urn:[A-Za-z0-9:._-]{3,180})$'),
 category_code text NOT NULL CHECK (category_code ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$'),
 version integer NOT NULL CHECK (version >= 1),
 grace_seconds integer NOT NULL CHECK (grace_seconds BETWEEN 0 AND 604800),
 is_critical boolean NOT NULL,
 requires_verification boolean NOT NULL,
 escalate_after_seconds integer CHECK (escalate_after_seconds IS NULL OR escalate_after_seconds BETWEEN 0 AND 604800),
 source_ref text NOT NULL CHECK (length(btrim(source_ref)) BETWEEN 3 AND 300),
 status text NOT NULL CHECK (status IN ('PROPOSED','ACTIVE','REJECTED','RETIRED')),
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL,
 reviewed_by uuid,
 reviewed_at timestamptz,
 review_note text CHECK (review_note IS NULL OR length(btrim(review_note)) BETWEEN 1 AND 300),
 retired_by uuid,
 retired_at timestamptz,
 PRIMARY KEY (tenant_id, facility_id, policy_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, category_system, category_code, version),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 -- a critical category must state its escalation delay explicitly; a non-critical one has none (no implicit default anywhere)
 CHECK (is_critical = (escalate_after_seconds IS NOT NULL)),
 CHECK ((status = 'PROPOSED') = (reviewed_by IS NULL AND reviewed_at IS NULL)),
 CHECK (reviewed_by IS NULL OR reviewed_by <> proposed_by),
 CHECK (review_note IS NOT NULL OR status <> 'REJECTED'),
 CHECK ((status = 'RETIRED') = (retired_by IS NOT NULL AND retired_at IS NOT NULL))
);
CREATE UNIQUE INDEX nursing_policy_one_active ON nursing_task_policies(tenant_id, facility_id, category_system, category_code) WHERE status = 'ACTIVE';
CREATE UNIQUE INDEX nursing_policy_one_proposed ON nursing_task_policies(tenant_id, facility_id, category_system, category_code) WHERE status = 'PROPOSED';
ALTER TABLE nursing_task_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE nursing_task_policies FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nursing_task_policies FROM PUBLIC;

CREATE FUNCTION nursing_task_policies_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'nursing policies are never deleted' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.policy_id,NEW.command_id,NEW.category_system,NEW.category_code,NEW.version,NEW.grace_seconds,NEW.is_critical,NEW.requires_verification,NEW.escalate_after_seconds,NEW.source_ref,NEW.authorization_ref,NEW.proposed_by,NEW.proposed_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.policy_id,OLD.command_id,OLD.category_system,OLD.category_code,OLD.version,OLD.grace_seconds,OLD.is_critical,OLD.requires_verification,OLD.escalate_after_seconds,OLD.source_ref,OLD.authorization_ref,OLD.proposed_by,OLD.proposed_at) THEN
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
CREATE TRIGGER nursing_task_policies_guard BEFORE UPDATE OR DELETE ON nursing_task_policies FOR EACH ROW EXECUTE FUNCTION nursing_task_policies_guard();
