-- MEDICURIA V140 - M01 reviewed unmerge. Forward-only: V023 is not edited. MERGED stays terminal unless a DIFFERENT person approved an unmerge of that exact merge.
-- Authority-free (no GRANT / CREATE POLICY): the runtime policies and grants live in db/runtime-authority/R140.
-- A merge never moved clinical rows (it only sets the pointer), so an unmerge has nothing to re-home. Synthetic-fixture tested only; no hospital approval is implied.
CREATE TABLE patient_unmerge_requests (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 request_id uuid NOT NULL,
 merge_request_id uuid NOT NULL,
 source_patient_id uuid NOT NULL,
 target_patient_id uuid NOT NULL,
 merged_revision bigint NOT NULL CHECK (merged_revision > 0),
 restore_status text NOT NULL CHECK (restore_status IN ('PROVISIONAL','VERIFIED')),
 evidence_ref text NOT NULL CHECK (evidence_ref ~ '^[A-Za-z0-9:._/-]{8,200}$'),
 requested_by uuid NOT NULL,
 requested_at timestamptz NOT NULL,
 status text NOT NULL CHECK (status IN ('PENDING','APPROVED','REJECTED')),
 decided_by uuid,
 decided_at timestamptz,
 decision_reason text CHECK (decision_reason IS NULL OR decision_reason ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 PRIMARY KEY (tenant_id, facility_id, request_id),
 FOREIGN KEY (tenant_id, facility_id, merge_request_id) REFERENCES patient_merge_requests(tenant_id, facility_id, request_id),
 FOREIGN KEY (tenant_id, source_patient_id, facility_id) REFERENCES patient_master_index(tenant_id, patient_id, home_facility_id),
 FOREIGN KEY (tenant_id, target_patient_id, facility_id) REFERENCES patient_master_index(tenant_id, patient_id, home_facility_id),
 CHECK ((status = 'PENDING') = (decided_by IS NULL AND decided_at IS NULL AND decision_reason IS NULL)),
 CHECK (decided_by IS NULL OR decided_by <> requested_by)
);
CREATE UNIQUE INDEX patient_unmerge_one_pending_per_source ON patient_unmerge_requests(tenant_id, source_patient_id) WHERE status = 'PENDING';
CREATE UNIQUE INDEX patient_unmerge_once_per_merge ON patient_unmerge_requests(tenant_id, merge_request_id) WHERE status = 'APPROVED';
ALTER TABLE patient_unmerge_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_unmerge_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON patient_unmerge_requests FROM PUBLIC;

-- The V023 event-kind checks carry generated names, so they are found by definition and replaced with the widened set.
DO $widen$
DECLARE r record;
BEGIN
 FOR r IN SELECT conname FROM pg_constraint WHERE conrelid='patient_identity_events'::regclass AND contype='c'
   AND (pg_get_constraintdef(oid) LIKE '%MERGE_REQUESTED%') LOOP
  EXECUTE format('ALTER TABLE patient_identity_events DROP CONSTRAINT %I',r.conname);
 END LOOP;
END $widen$;
ALTER TABLE patient_identity_events ADD CONSTRAINT patient_identity_events_kind_v140 CHECK (event_kind IN ('DEMOGRAPHICS_UPDATED','DEMOGRAPHICS_CORRECTED','IDENTITY_VERIFIED','MERGE_REQUESTED','MERGE_APPROVED','MERGE_REJECTED','UNMERGE_REQUESTED','UNMERGE_APPROVED','UNMERGE_REJECTED'));
ALTER TABLE patient_identity_events ADD CONSTRAINT patient_identity_events_evidence_v140 CHECK (event_kind NOT IN ('IDENTITY_VERIFIED','MERGE_REQUESTED','UNMERGE_REQUESTED') OR evidence_ref IS NOT NULL);
ALTER TABLE patient_identity_events ADD CONSTRAINT patient_identity_events_related_v140 CHECK ((event_kind IN ('MERGE_REQUESTED','MERGE_APPROVED','MERGE_REJECTED','UNMERGE_REQUESTED','UNMERGE_APPROVED','UNMERGE_REJECTED')) = (related_patient_id IS NOT NULL));

-- The guard replaces V023's body. Every V023 rule is kept; two change: leaving MERGED needs an approved unmerge of that exact merge and revision,
-- and an unmerged merge request can no longer authorize a new merge.
CREATE OR REPLACE FUNCTION patient_master_index_transition_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NEW.tenant_id <> OLD.tenant_id OR NEW.patient_id <> OLD.patient_id OR NEW.home_facility_id <> OLD.home_facility_id THEN
  RAISE EXCEPTION 'patient identity keys are immutable' USING ERRCODE = '23514';
 END IF;
 IF NEW.revision <> OLD.revision + 1 THEN
  RAISE EXCEPTION 'patient revision must advance by exactly one' USING ERRCODE = '23514';
 END IF;
 IF OLD.identity_status = 'MERGED' THEN
  IF NEW.identity_status NOT IN ('PROVISIONAL','VERIFIED') OR NEW.merged_into_patient_id IS NOT NULL OR NOT EXISTS (
    SELECT 1 FROM patient_unmerge_requests u WHERE u.tenant_id = OLD.tenant_id AND u.source_patient_id = OLD.patient_id
     AND u.target_patient_id = OLD.merged_into_patient_id AND u.merged_revision = OLD.revision AND u.status = 'APPROVED' AND u.restore_status = NEW.identity_status) THEN
   RAISE EXCEPTION 'a merged patient is terminal without an approved unmerge' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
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
    AND m.target_patient_id = NEW.merged_into_patient_id AND m.status = 'APPROVED'
    AND NOT EXISTS (SELECT 1 FROM patient_unmerge_requests u WHERE u.tenant_id = m.tenant_id AND u.merge_request_id = m.request_id AND u.status = 'APPROVED')) THEN
  RAISE EXCEPTION 'a merge requires an approved merge request' USING ERRCODE = '23514';
 END IF;
 IF NEW.identity_status <> 'MERGED' AND NEW.merged_into_patient_id IS NOT NULL THEN
  RAISE EXCEPTION 'merged_into only for merged patients' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
