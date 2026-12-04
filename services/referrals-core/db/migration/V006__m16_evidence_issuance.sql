-- MEDICURIA M16 V006: two-person issuance ledger for medicuria_referral.authority_proofs, and the two-person facility settings it reads.
-- Schema only. Grants for the dedicated issuer login are in db/runtime-authority/R001. The runtime gets nothing here.
-- Requests and settings are append-only: a request is decided once and revoked at most once; a setting version is decided once.
BEGIN;
CREATE TABLE medicuria_referral.evidence_requests(
 request_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 kind varchar(32) NOT NULL CHECK(kind ~ '^[A-Z][A-Z0-9_]{1,31}$'),
 subject_ref uuid NOT NULL,
 claim jsonb NOT NULL CHECK(jsonb_typeof(claim)='object' AND octet_length(claim::text)<=4096
  AND claim ?& ARRAY['patient_ref','referral_id','recipient_facility','kind','issuer','valid_from','valid_until','digest_sha256']),
 claim_sha256 char(64) NOT NULL CHECK(claim_sha256 ~ '^[0-9a-f]{64}$'),
 requested_by uuid NOT NULL,request_command uuid NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 state varchar(8) NOT NULL DEFAULT 'PENDING' CHECK(state IN('PENDING','ISSUED','REJECTED','REVOKED')),
 decided_by uuid,decision_command uuid,decided_at timestamptz,decision_reason varchar(500),
 proof_id uuid,signature_key_id varchar(40),signature varchar(200),
 revoked_by uuid,revoke_command uuid,revoked_at timestamptz,revocation_reason varchar(500),
 UNIQUE(cell_id,facility_id,requested_by,request_command),
 FOREIGN KEY(cell_id,facility_id,proof_id) REFERENCES medicuria_referral.authority_proofs(cell_id,facility_id,proof_id),
 CONSTRAINT m16_evidence_no_self_issue CHECK(decided_by IS NULL OR decided_by<>requested_by),
 CONSTRAINT m16_evidence_request_shape CHECK(
  (state='PENDING' AND decided_by IS NULL AND decision_command IS NULL AND decided_at IS NULL AND proof_id IS NULL
   AND signature IS NULL AND revoked_by IS NULL)
  OR (state='REJECTED' AND decided_by IS NOT NULL AND decision_command IS NOT NULL AND decided_at IS NOT NULL
   AND decision_reason IS NOT NULL AND proof_id IS NULL AND signature IS NULL AND revoked_by IS NULL)
  OR (state IN('ISSUED','REVOKED') AND decided_by IS NOT NULL AND decision_command IS NOT NULL AND decided_at IS NOT NULL
   AND proof_id IS NOT NULL AND signature_key_id IS NOT NULL AND signature IS NOT NULL
   AND (state='ISSUED')=(revoked_by IS NULL) AND (revoked_by IS NULL)=(revoke_command IS NULL)
   AND (revoked_by IS NULL)=(revoked_at IS NULL) AND (revoked_by IS NULL)=(revocation_reason IS NULL)))
);
CREATE INDEX m16_evidence_requests_recent ON medicuria_referral.evidence_requests(cell_id,facility_id,state,requested_at DESC);

CREATE TABLE medicuria_referral.evidence_settings(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 setting_key varchar(40) NOT NULL CHECK(setting_key IN('issuers','max_validity_days')),
 version bigint NOT NULL CHECK(version>=1),
 value jsonb NOT NULL CHECK(jsonb_typeof(value) IN('array','number') AND octet_length(value::text)<=8192),
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 proposed_by uuid NOT NULL,propose_command uuid NOT NULL,
 proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 state varchar(8) NOT NULL DEFAULT 'PROPOSED' CHECK(state IN('PROPOSED','APPROVED','REJECTED')),
 decided_by uuid,decide_command uuid,decided_at timestamptz,
 PRIMARY KEY(cell_id,facility_id,setting_key,version),
 UNIQUE(cell_id,facility_id,proposed_by,propose_command),
 CONSTRAINT m16_setting_four_eyes CHECK(decided_by IS NULL OR decided_by<>proposed_by),
 CONSTRAINT m16_setting_shape CHECK((state='PROPOSED')=(decided_by IS NULL) AND (decided_by IS NULL)=(decide_command IS NULL)
  AND (decided_by IS NULL)=(decided_at IS NULL))
);
CREATE UNIQUE INDEX m16_one_open_setting_proposal ON medicuria_referral.evidence_settings(cell_id,facility_id,setting_key)
 WHERE state='PROPOSED';

CREATE FUNCTION medicuria_referral.evidence_request_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE decision text[] := ARRAY['state','decided_by','decision_command','decided_at','decision_reason','proof_id','signature_key_id','signature'];
DECLARE revocation text[] := ARRAY['state','revoked_by','revoke_command','revoked_at','revocation_reason'];
BEGIN
 IF TG_OP<>'UPDATE' OR NOT(
  (OLD.state='PENDING' AND NEW.state IN('ISSUED','REJECTED') AND (to_jsonb(NEW)-decision)=(to_jsonb(OLD)-decision))
  OR (OLD.state='ISSUED' AND NEW.state='REVOKED' AND (to_jsonb(NEW)-revocation)=(to_jsonb(OLD)-revocation))) THEN
  RAISE EXCEPTION 'm16_evidence_request_immutable' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m16_evidence_request_guard BEFORE UPDATE OR DELETE ON medicuria_referral.evidence_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_referral.evidence_request_guard();
CREATE TRIGGER m16_evidence_request_no_truncate BEFORE TRUNCATE ON medicuria_referral.evidence_requests
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_referral.evidence_request_guard();

CREATE FUNCTION medicuria_referral.evidence_setting_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE decision text[] := ARRAY['state','decided_by','decide_command','decided_at'];
BEGIN
 IF TG_OP<>'UPDATE' OR OLD.state<>'PROPOSED' OR NEW.state NOT IN('APPROVED','REJECTED')
  OR (to_jsonb(NEW)-decision)<>(to_jsonb(OLD)-decision) THEN
  RAISE EXCEPTION 'm16_evidence_setting_immutable' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m16_evidence_setting_guard BEFORE UPDATE OR DELETE ON medicuria_referral.evidence_settings
 FOR EACH ROW EXECUTE FUNCTION medicuria_referral.evidence_setting_guard();
CREATE TRIGGER m16_evidence_setting_no_truncate BEFORE TRUNCATE ON medicuria_referral.evidence_settings
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_referral.evidence_setting_guard();

-- Database backstop: the issuer login writes a proof only for the pending request named in this transaction, exactly as claimed,
-- and never as the person who requested it. Migration-owner fixtures are not this login.
CREATE FUNCTION medicuria_referral.proof_requires_issuance() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE r medicuria_referral.evidence_requests%ROWTYPE;
BEGIN
 IF current_user<>'medicuria_referral_evidence_issuer' THEN RETURN NEW; END IF;
 SELECT * INTO r FROM medicuria_referral.evidence_requests
  WHERE request_id=NULLIF(current_setting('medicuria.evidence_request',true),'')::uuid
   AND cell_id=NEW.cell_id AND facility_id=NEW.facility_id FOR UPDATE;
 IF NOT FOUND OR r.state<>'PENDING' OR r.requested_by=NEW.external_actor
  OR jsonb_populate_record(NEW,r.claim) IS DISTINCT FROM NEW THEN
  RAISE EXCEPTION 'm16_proof_requires_independent_request' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m16_proof_requires_issuance BEFORE INSERT ON medicuria_referral.authority_proofs
 FOR EACH ROW EXECUTE FUNCTION medicuria_referral.proof_requires_issuance();

DO $policy$ DECLARE tbl text;BEGIN
 FOREACH tbl IN ARRAY ARRAY['evidence_requests','evidence_settings'] LOOP
  EXECUTE format('ALTER TABLE medicuria_referral.%I ENABLE ROW LEVEL SECURITY',tbl);
  EXECUTE format('ALTER TABLE medicuria_referral.%I FORCE ROW LEVEL SECURITY',tbl);
  EXECUTE format('REVOKE ALL ON medicuria_referral.%I FROM PUBLIC',tbl);
  EXECUTE format('CREATE POLICY scope ON medicuria_referral.%I USING
  (cell_id::text=current_setting(''medicuria.cell'',true)
   AND facility_id::text=current_setting(''medicuria.facility'',true))
  WITH CHECK(cell_id::text=current_setting(''medicuria.cell'',true)
   AND facility_id::text=current_setting(''medicuria.facility'',true))',tbl);
 END LOOP;
END $policy$;
REVOKE ALL ON FUNCTION medicuria_referral.evidence_request_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_referral.evidence_setting_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_referral.proof_requires_issuance() FROM PUBLIC;
-- The M39 cell write fence covers the new tables as well.
DO $$ BEGIN
 IF to_regprocedure('medicuria_referral_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_referral_fence.m39_attach_cell_write_fence();
 END IF;
END $$;
COMMIT;
