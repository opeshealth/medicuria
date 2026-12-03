-- MEDICURIA V032: maker-checker request ledger for external_evidence.
-- Schema only. Grants and policies live in db/runtime-authority/R001; the table is FORCE RLS with no
-- policy here, so it is default-deny until the overlay is applied. The runtime role never gets access.
BEGIN;
CREATE TABLE medicuria_operations.evidence_issuance_requests(
 request_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 item_id uuid NOT NULL,
 module_id varchar(3) NOT NULL,
 for_action varchar(64) NOT NULL CHECK(for_action ~ '^[A-Z_]{2,64}$'),
 expected_version bigint NOT NULL CHECK(expected_version>=1),
 evidence_kind varchar(64) NOT NULL,
 external_ref varchar(160) NOT NULL CHECK(external_ref <> ''),
 issuer_ref varchar(160) NOT NULL CHECK(issuer_ref <> ''),
 digest_sha256 char(64) NOT NULL CHECK(digest_sha256 ~ '^[0-9a-f]{64}$'),
 valid_from timestamptz NOT NULL,
 valid_until timestamptz NOT NULL,
 requested_by uuid NOT NULL,
 request_command uuid NOT NULL,
 request_hash char(64) NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 state varchar(10) NOT NULL DEFAULT 'PENDING' CHECK(state IN('PENDING','ISSUED','REJECTED')),
 decided_by uuid,
 decision_command uuid,
 decided_at timestamptz,
 decision_reason varchar(500),
 evidence_id uuid REFERENCES medicuria_operations.external_evidence(evidence_id),
 CHECK(valid_until>valid_from),
 CONSTRAINT evidence_request_no_self_issue CHECK(decided_by IS NULL OR decided_by<>requested_by),
 CONSTRAINT evidence_request_decision_shape CHECK(
  (state='PENDING' AND decided_by IS NULL AND decision_command IS NULL AND decided_at IS NULL AND evidence_id IS NULL)
  OR (state='ISSUED' AND decided_by IS NOT NULL AND decision_command IS NOT NULL AND decided_at IS NOT NULL AND evidence_id IS NOT NULL)
  OR (state='REJECTED' AND decided_by IS NOT NULL AND decision_command IS NOT NULL AND decided_at IS NOT NULL
      AND evidence_id IS NULL AND decision_reason IS NOT NULL)),
 UNIQUE(cell_id,facility_id,requested_by,request_command),
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id)
);
CREATE UNIQUE INDEX evidence_request_one_pending ON medicuria_operations.evidence_issuance_requests
 (cell_id,facility_id,item_id,for_action,expected_version,evidence_kind,external_ref) WHERE state='PENDING';
CREATE INDEX evidence_request_item ON medicuria_operations.evidence_issuance_requests
 (cell_id,facility_id,item_id,requested_at DESC);
ALTER TABLE medicuria_operations.evidence_issuance_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.evidence_issuance_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.evidence_issuance_requests FROM PUBLIC;

-- A request is decided once, and only the decision columns may change.
CREATE FUNCTION medicuria_operations.evidence_request_immutable() RETURNS trigger
LANGUAGE plpgsql AS $f$
DECLARE decision text[] := ARRAY['state','decided_by','decision_command','decided_at','decision_reason','evidence_id'];
BEGIN
 IF TG_OP='DELETE' OR OLD.state<>'PENDING' OR NEW.state='PENDING'
  OR (to_jsonb(NEW)-decision) IS DISTINCT FROM (to_jsonb(OLD)-decision) THEN
  RAISE EXCEPTION 'evidence_request_immutable' USING ERRCODE='23000';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER evidence_request_immutable BEFORE UPDATE OR DELETE ON medicuria_operations.evidence_issuance_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.evidence_request_immutable();

-- Database backstop: the issuer login can only write evidence that a different actor requested,
-- and neither actor may be the record's maker. Migration-owner fixtures are not this role.
CREATE FUNCTION medicuria_operations.evidence_requires_independent_request() RETURNS trigger
LANGUAGE plpgsql AS $f$
BEGIN
 IF current_user='medicuria_operations_evidence_issuer' AND NOT EXISTS(
   SELECT 1 FROM medicuria_operations.evidence_issuance_requests r
   JOIN medicuria_operations.items i ON i.cell_id=r.cell_id AND i.facility_id=r.facility_id AND i.id=r.item_id
   WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.item_id=NEW.item_id
     AND r.for_action=NEW.for_action AND r.expected_version=NEW.expected_version
     AND r.evidence_kind=NEW.evidence_kind AND r.external_ref=NEW.external_ref AND r.issuer_ref=NEW.issuer_ref
     AND r.digest_sha256=NEW.digest_sha256 AND r.valid_from=NEW.valid_from AND r.valid_until=NEW.valid_until
     AND r.state='PENDING' AND r.requested_by<>NEW.approver_id
     AND i.created_by<>NEW.approver_id AND i.created_by<>r.requested_by) THEN
  RAISE EXCEPTION 'evidence_requires_independent_request' USING ERRCODE='23000';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER evidence_requires_independent_request BEFORE INSERT ON medicuria_operations.external_evidence
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.evidence_requires_independent_request();
COMMIT;
