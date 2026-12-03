-- MEDICURIA V035 - M03 acuity (triage priority) POLICY governance. Additive and authority-free like V001-V026 (grants and policies live in
-- db/runtime-authority/R036).
--
-- NO DEFAULT SCALE: this migration inserts no row. The priority labels a clinician may assign at triage (and the optional reassessment
-- interval per label) are entered by a governance proposal that cites its clinical source (source_ref) and are activated by a DIFFERENT person
-- (maker-checker). Until a policy is ACTIVE for a facility, priority assignment through the policy-enforcing gateway fails closed. The system never
-- invents a triage scale, a label, a rank or an interval.

CREATE TABLE triage_acuity_policy_versions (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 policy_id uuid NOT NULL,
 command_id uuid NOT NULL,
 version integer NOT NULL CHECK (version >= 1),
 source_ref text NOT NULL CHECK (length(btrim(source_ref)) BETWEEN 3 AND 300),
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
 UNIQUE (tenant_id, facility_id, version),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 CHECK ((status = 'PROPOSED') = (reviewed_by IS NULL AND reviewed_at IS NULL)),
 CHECK (reviewed_by IS NULL OR reviewed_by <> proposed_by),
 CHECK (review_note IS NOT NULL OR status <> 'REJECTED'),
 CHECK ((status = 'RETIRED') = (retired_by IS NOT NULL AND retired_at IS NOT NULL))
);
CREATE UNIQUE INDEX triage_acuity_one_active ON triage_acuity_policy_versions(tenant_id, facility_id) WHERE status = 'ACTIVE';
CREATE UNIQUE INDEX triage_acuity_one_proposed ON triage_acuity_policy_versions(tenant_id, facility_id) WHERE status = 'PROPOSED';

-- The labels of one policy version. Immutable: a change is a new policy version.
CREATE TABLE triage_acuity_labels (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 policy_id uuid NOT NULL,
 label_code text NOT NULL CHECK (label_code ~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$'),
 rank integer NOT NULL CHECK (rank >= 1),
 label_en text NOT NULL CHECK (length(btrim(label_en)) BETWEEN 1 AND 80),
 label_fr text NOT NULL CHECK (length(btrim(label_fr)) BETWEEN 1 AND 80),
 reassess_after_seconds integer CHECK (reassess_after_seconds IS NULL OR reassess_after_seconds BETWEEN 1 AND 604800),
 PRIMARY KEY (tenant_id, facility_id, policy_id, label_code),
 UNIQUE (tenant_id, facility_id, policy_id, rank),
 FOREIGN KEY (tenant_id, facility_id, policy_id) REFERENCES triage_acuity_policy_versions(tenant_id, facility_id, policy_id)
);
ALTER TABLE triage_acuity_policy_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE triage_acuity_policy_versions FORCE ROW LEVEL SECURITY;
ALTER TABLE triage_acuity_labels ENABLE ROW LEVEL SECURITY;
ALTER TABLE triage_acuity_labels FORCE ROW LEVEL SECURITY;
REVOKE ALL ON triage_acuity_policy_versions, triage_acuity_labels FROM PUBLIC;

-- Content is immutable. Only PROPOSED -> ACTIVE | REJECTED and ACTIVE -> RETIRED; only review / retirement columns change. Never deleted.
CREATE FUNCTION triage_acuity_policy_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'triage acuity policies are never deleted' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.policy_id,NEW.command_id,NEW.version,NEW.source_ref,NEW.proposed_by,NEW.proposed_at)
    IS DISTINCT FROM ROW(OLD.tenant_id,OLD.facility_id,OLD.policy_id,OLD.command_id,OLD.version,OLD.source_ref,OLD.proposed_by,OLD.proposed_at) THEN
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
CREATE TRIGGER triage_acuity_policy_guard BEFORE UPDATE OR DELETE ON triage_acuity_policy_versions FOR EACH ROW EXECUTE FUNCTION triage_acuity_policy_guard();

CREATE FUNCTION triage_acuity_labels_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP IN ('UPDATE','DELETE') THEN RAISE EXCEPTION 'acuity labels are immutable; propose a new policy version' USING ERRCODE = '23514'; END IF;
 IF NOT EXISTS (SELECT 1 FROM triage_acuity_policy_versions p WHERE p.tenant_id=NEW.tenant_id AND p.facility_id=NEW.facility_id AND p.policy_id=NEW.policy_id AND p.status='PROPOSED') THEN
  RAISE EXCEPTION 'labels may only be added while the policy version is PROPOSED' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER triage_acuity_labels_guard BEFORE INSERT OR UPDATE OR DELETE ON triage_acuity_labels FOR EACH ROW EXECUTE FUNCTION triage_acuity_labels_guard();
