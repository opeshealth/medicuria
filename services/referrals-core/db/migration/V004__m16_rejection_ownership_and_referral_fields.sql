-- MEDICURIA M16 V004 - rejection returns ownership to the referring team, mandatory rejection reasons, and the fields
-- the UI/UX master requires on M16-S01..S05 (urgency, response deadline, capacity, transport, risks, outstanding results,
-- attachments, returned advice). Additive to V001-V003. Clinical content stays out of this service: attachments and
-- returned advice are references and digests, capacity/transport/risk/result values are caller-supplied governed codes.
BEGIN;

-- 1. Preparation fields. Existing rows predate them and stay NULL; the service requires them on every new referral.
ALTER TABLE medicuria_referral.referrals
 ADD COLUMN urgency varchar(16) CHECK(urgency IS NULL OR urgency IN('ROUTINE','URGENT','EMERGENCY')),
 ADD COLUMN response_deadline timestamptz,
 ADD COLUMN reopened_by uuid,
 ADD CONSTRAINT referrals_reopen_independent CHECK(reopened_by IS NULL OR authorized_by IS NULL OR authorized_by<>reopened_by),
 -- Generated, so ownership can never drift from the lifecycle state: the receiving team owns the patient only from acceptance
 -- until attendance; any other state, including rejection, leaves responsibility with the referring team.
 ADD COLUMN owner_side varchar(9) GENERATED ALWAYS AS
  (CASE WHEN status IN('ACCEPTED','TRANSFERRED','ATTENDED') THEN 'RECEIVING' ELSE 'REFERRING' END) STORED;

-- 2. A rejected referral comes back to the referring team, which reopens it as a draft (full maker-checker again) or withdraws it.
CREATE OR REPLACE FUNCTION medicuria_referral.referral_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm16_referral_delete_denied' USING ERRCODE='23514';END IF;
 IF NEW.version<>OLD.version+1 OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.patient_ref,
 NEW.recipient_facility,NEW.reason_code,NEW.summary_sha256,NEW.consent_proof_id,
 NEW.creator_id,NEW.created_at,NEW.urgency,NEW.response_deadline)
 IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.patient_ref,
 OLD.recipient_facility,OLD.reason_code,OLD.summary_sha256,OLD.consent_proof_id,
 OLD.creator_id,OLD.created_at,OLD.urgency,OLD.response_deadline)
 OR NOT(
 (OLD.status='DRAFT' AND NEW.status IN('AUTHORIZED','CANCELLED')) OR
 (OLD.status='AUTHORIZED' AND NEW.status IN('SENT','CANCELLED','WITHDRAWN')) OR
 (OLD.status='SENT' AND NEW.status IN('ACCEPTED','REJECTED','WITHDRAWN')) OR
 (OLD.status='REJECTED' AND NEW.status IN('DRAFT','WITHDRAWN')) OR
 (OLD.status='ACCEPTED' AND NEW.status='TRANSFERRED') OR
 (OLD.status='TRANSFERRED' AND NEW.status='ATTENDED') OR
 (OLD.status='ATTENDED' AND NEW.status='CLOSED')
 ) THEN RAISE EXCEPTION 'm16_invalid_referral_transition' USING ERRCODE='23514';END IF;
 -- Reopening must clear the earlier approvals, so the referral cannot be re-sent on a stale authorization.
 IF OLD.status='REJECTED' AND NEW.status='DRAFT' AND (NEW.reopened_by IS NULL OR NEW.authorized_by IS NOT NULL
  OR NEW.sent_by IS NOT NULL OR NEW.acceptance_actor IS NOT NULL OR NEW.receiving_proof_id IS NOT NULL
  OR NEW.decision IS NOT NULL OR NEW.decision_at IS NOT NULL)
 THEN RAISE EXCEPTION 'm16_reopen_must_reset_approvals' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;

-- 3. Rejection and reopening carry a reason in the immutable history, like withdrawal, whatever the caller does.
CREATE OR REPLACE FUNCTION medicuria_referral.withdraw_reason_required() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF (NEW.status IN('WITHDRAWN','REJECTED') OR (NEW.status='DRAFT' AND NEW.version>1)) AND NOT EXISTS(
   SELECT 1 FROM medicuria_referral.transition_events e
   WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.referral_id=NEW.id AND e.version=NEW.version
    AND e.to_status=NEW.status AND e.reason_code IS NOT NULL)
 THEN RAISE EXCEPTION 'm16_%_reason_required',lower(NEW.status) USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;

-- 4. Attachments: references and digests of documents held by the document authority.
CREATE TABLE medicuria_referral.referral_attachments(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,referral_id uuid NOT NULL,document_ref uuid NOT NULL,
 kind_code varchar(64) NOT NULL CHECK(kind_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 digest_sha256 char(64) NOT NULL CHECK(digest_sha256 ~ '^[0-9a-f]{64}$'),
 added_by uuid NOT NULL,added_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,referral_id,document_ref),
 FOREIGN KEY(cell_id,facility_id,referral_id) REFERENCES medicuria_referral.referrals(cell_id,facility_id,id)
);

-- 5. Step data recorded with the transition that captured it. Append-only, so a reopened referral keeps what the earlier round recorded.
CREATE TABLE medicuria_referral.transition_details(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,referral_id uuid NOT NULL,version bigint NOT NULL CHECK(version>=1),
 capacity_code varchar(64) CHECK(capacity_code IS NULL OR capacity_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 transport_code varchar(64) CHECK(transport_code IS NULL OR transport_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 risk_codes text[] CHECK(risk_codes IS NULL OR cardinality(risk_codes)<=32),
 outstanding_result_codes text[] CHECK(outstanding_result_codes IS NULL OR cardinality(outstanding_result_codes)<=32),
 returned_advice_sha256 char(64) CHECK(returned_advice_sha256 IS NULL OR returned_advice_sha256 ~ '^[0-9a-f]{64}$'),
 recorded_by uuid NOT NULL,recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,referral_id,version),
 FOREIGN KEY(cell_id,facility_id,referral_id,version)
  REFERENCES medicuria_referral.transition_events(cell_id,facility_id,referral_id,version)
);

CREATE TRIGGER m16_attachment_immutable BEFORE UPDATE OR DELETE ON medicuria_referral.referral_attachments
 FOR EACH ROW EXECUTE FUNCTION medicuria_referral.immutable();
CREATE TRIGGER m16_detail_immutable BEFORE UPDATE OR DELETE ON medicuria_referral.transition_details
 FOR EACH ROW EXECUTE FUNCTION medicuria_referral.immutable();

DO $policy$ DECLARE tbl text;BEGIN
 FOREACH tbl IN ARRAY ARRAY['referral_attachments','transition_details'] LOOP
  EXECUTE format('ALTER TABLE medicuria_referral.%I ENABLE ROW LEVEL SECURITY',tbl);
  EXECUTE format('ALTER TABLE medicuria_referral.%I FORCE ROW LEVEL SECURITY',tbl);
  EXECUTE format('CREATE POLICY scope ON medicuria_referral.%I USING
  (cell_id::text=current_setting(''medicuria.cell'',true)
   AND facility_id::text=current_setting(''medicuria.facility'',true))
  WITH CHECK(cell_id::text=current_setting(''medicuria.cell'',true)
   AND facility_id::text=current_setting(''medicuria.facility'',true))',tbl);
 END LOOP;
END $policy$;
GRANT SELECT,INSERT ON medicuria_referral.referral_attachments TO medicuria_referral_runtime;
GRANT SELECT,INSERT ON medicuria_referral.transition_details TO medicuria_referral_runtime;
COMMIT;
