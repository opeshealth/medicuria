-- V003: M32 configurable, versioned, independently reviewed retention policies; legal holds;
-- erasure/restriction request workflow. M32 records decisions and fulfilment evidence only:
-- it never deletes clinical data and never ships any statutory retention period (policies are data).
BEGIN;
CREATE TABLE medicuria_privacy.retention_policies(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 record_class varchar(64) NOT NULL CHECK(record_class ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 retention_days int NOT NULL CHECK(retention_days BETWEEN 0 AND 73000),
 disposition varchar(12) NOT NULL CHECK(disposition IN ('ERASE','ANONYMIZE')),
 basis_ref varchar(160) NOT NULL CHECK(length(btrim(basis_ref))>=3),
 status varchar(8) NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','ACTIVE','RETIRED')),
 creator_id uuid NOT NULL,reviewer_id uuid,retired_by uuid,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 CHECK(reviewer_id IS NULL OR reviewer_id<>creator_id),
 CHECK((status='DRAFT')=(reviewer_id IS NULL)),
 CHECK((status='RETIRED')=(retired_by IS NOT NULL))
);
CREATE UNIQUE INDEX m32_one_active_policy ON medicuria_privacy.retention_policies
 (cell_id,facility_id,record_class) WHERE status='ACTIVE';
CREATE TABLE medicuria_privacy.legal_holds(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 subject_ref uuid NOT NULL,
 record_class varchar(64) CHECK(record_class IS NULL OR record_class ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 reason varchar(64) NOT NULL CHECK(reason ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 basis_ref varchar(160) NOT NULL CHECK(length(btrim(basis_ref))>=3),
 status varchar(8) NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','RELEASED')),
 placed_by uuid NOT NULL,released_by uuid,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),released_at timestamptz,
 UNIQUE(cell_id,facility_id,id),
 CHECK((status='RELEASED')=(released_by IS NOT NULL AND released_at IS NOT NULL)),
 CHECK(released_by IS NULL OR released_by<>placed_by)
);
CREATE INDEX m32_hold_subject ON medicuria_privacy.legal_holds(cell_id,facility_id,subject_ref,status);
CREATE TABLE medicuria_privacy.erasure_requests(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 subject_ref uuid NOT NULL,
 record_class varchar(64) NOT NULL CHECK(record_class ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 policy_id uuid NOT NULL,record_reference_date timestamptz NOT NULL,eligible_at timestamptz NOT NULL,
 status varchar(10) NOT NULL DEFAULT 'REQUESTED'
  CHECK(status IN ('REQUESTED','APPROVED','DENIED','FULFILLED')),
 requester_id uuid NOT NULL,reviewer_id uuid,reason varchar(64),
 fulfilled_by uuid,fulfilment_ref varchar(160),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 reviewed_at timestamptz,fulfilled_at timestamptz,
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,policy_id) REFERENCES medicuria_privacy.retention_policies(cell_id,facility_id,id),
 CHECK(reviewer_id IS NULL OR reviewer_id<>requester_id),
 CHECK((status='REQUESTED')=(reviewer_id IS NULL AND reviewed_at IS NULL)),
 CHECK(status<>'DENIED' OR reason IS NOT NULL),
 CHECK((status='FULFILLED')=(fulfilled_by IS NOT NULL AND fulfilment_ref IS NOT NULL AND fulfilled_at IS NOT NULL)),
 CHECK(fulfilled_by IS NULL OR fulfilled_by<>requester_id)
);
CREATE INDEX m32_erasure_queue ON medicuria_privacy.erasure_requests
 (cell_id,facility_id,status,created_at DESC,id);

CREATE FUNCTION medicuria_privacy.policy_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'privacy_policy_no_delete' USING ERRCODE='23514';END IF;
 IF ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.record_class,NEW.retention_days,NEW.disposition,
  NEW.basis_ref,NEW.creator_id,NEW.created_at)
 IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.record_class,OLD.retention_days,
  OLD.disposition,OLD.basis_ref,OLD.creator_id,OLD.created_at)
 OR NEW.version<>OLD.version+1
 OR NOT((OLD.status='DRAFT' AND NEW.status='ACTIVE') OR (OLD.status='ACTIVE' AND NEW.status='RETIRED'))
 OR (OLD.reviewer_id IS NOT NULL AND NEW.reviewer_id IS DISTINCT FROM OLD.reviewer_id) THEN
  RAISE EXCEPTION 'privacy_policy_transition_denied' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m32_policy_guard BEFORE UPDATE OR DELETE ON medicuria_privacy.retention_policies
 FOR EACH ROW EXECUTE FUNCTION medicuria_privacy.policy_guard();
CREATE FUNCTION medicuria_privacy.hold_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'privacy_hold_no_delete' USING ERRCODE='23514';END IF;
 IF OLD.status<>'ACTIVE' OR NEW.status<>'RELEASED' OR NEW.version<>OLD.version+1 OR
  ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.subject_ref,NEW.record_class,NEW.reason,NEW.basis_ref,
   NEW.placed_by,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.subject_ref,OLD.record_class,OLD.reason,
   OLD.basis_ref,OLD.placed_by,OLD.created_at) THEN
  RAISE EXCEPTION 'privacy_hold_transition_denied' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m32_hold_guard BEFORE UPDATE OR DELETE ON medicuria_privacy.legal_holds
 FOR EACH ROW EXECUTE FUNCTION medicuria_privacy.hold_guard();
CREATE FUNCTION medicuria_privacy.erasure_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'privacy_erasure_no_delete' USING ERRCODE='23514';END IF;
 IF NEW.version<>OLD.version+1 OR
  ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.subject_ref,NEW.record_class,NEW.policy_id,
   NEW.record_reference_date,NEW.eligible_at,NEW.requester_id,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.subject_ref,OLD.record_class,OLD.policy_id,
   OLD.record_reference_date,OLD.eligible_at,OLD.requester_id,OLD.created_at)
  OR NOT((OLD.status='REQUESTED' AND NEW.status IN('APPROVED','DENIED'))
      OR (OLD.status='APPROVED' AND NEW.status='FULFILLED'))
  OR (OLD.reviewer_id IS NOT NULL AND NEW.reviewer_id IS DISTINCT FROM OLD.reviewer_id) THEN
  RAISE EXCEPTION 'privacy_erasure_transition_denied' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m32_erasure_guard BEFORE UPDATE OR DELETE ON medicuria_privacy.erasure_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_privacy.erasure_guard();

DO $policy$ DECLARE name text; BEGIN
 FOREACH name IN ARRAY ARRAY['retention_policies','legal_holds','erasure_requests'] LOOP
  EXECUTE format('ALTER TABLE medicuria_privacy.%I ENABLE ROW LEVEL SECURITY',name);
  EXECUTE format('ALTER TABLE medicuria_privacy.%I FORCE ROW LEVEL SECURITY',name);
  EXECUTE format('CREATE POLICY cell_facility_boundary ON medicuria_privacy.%I USING
   (cell_id::text=current_setting(''medicuria.cell'',true) AND
    facility_id::text=current_setting(''medicuria.facility'',true))
   WITH CHECK (cell_id::text=current_setting(''medicuria.cell'',true) AND
    facility_id::text=current_setting(''medicuria.facility'',true))',name);
 END LOOP;
END $policy$;
GRANT SELECT,INSERT,UPDATE ON medicuria_privacy.retention_policies,medicuria_privacy.legal_holds,
 medicuria_privacy.erasure_requests TO medicuria_privacy_runtime;
REVOKE ALL ON FUNCTION medicuria_privacy.policy_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_privacy.hold_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_privacy.erasure_guard() FROM PUBLIC;
COMMIT;
