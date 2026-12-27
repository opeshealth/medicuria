-- Undo of V569. Run by a person, only after the earlier referrals-core runs again. It stops when a reply was written: replies are records and stay.
-- The migrator's list still names V569 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_referral.referrals,medicuria_referral.referral_notices IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_referral.referral_notices WHERE kind='OUTSIDE_REPLY') THEN RAISE EXCEPTION 'replies of outside hospitals are recorded: keep V569';END IF;
END $u$;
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
CREATE OR REPLACE FUNCTION medicuria_referral.referral_notice_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE r record;
BEGIN
 SELECT recipient_facility,status,version INTO r FROM medicuria_referral.referrals
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.sender_facility AND id=NEW.referral_id;
 IF NOT FOUND OR r.recipient_facility<>NEW.recipient_facility OR r.version<>NEW.referral_version
 THEN RAISE EXCEPTION 'm16_notice_referral_mismatch' USING ERRCODE='23514';END IF;
 IF r.status<>'SENT' AND NOT(NEW.kind='URGENT' AND r.status IN('ACCEPTED','TRANSFERRED','ATTENDED'))
 THEN RAISE EXCEPTION 'm16_notice_wrong_state' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
ALTER TABLE medicuria_referral.referrals DROP CONSTRAINT referrals_receiving_proof,DROP CONSTRAINT referrals_handover_proof,DROP CONSTRAINT referrals_attended,
 DROP CONSTRAINT referrals_closed,DROP CONSTRAINT referrals_reply_only_closed,DROP COLUMN closed_on_reply,
 ADD CHECK(status NOT IN('ACCEPTED','REJECTED','TRANSFERRED','ATTENDED','CLOSED') OR receiving_proof_id IS NOT NULL),
 ADD CHECK(status NOT IN('TRANSFERRED','ATTENDED','CLOSED') OR handover_proof_id IS NOT NULL),
 ADD CHECK(status NOT IN('ATTENDED','CLOSED') OR attended_at IS NOT NULL),
 ADD CHECK(status<>'CLOSED' OR (closed_at IS NOT NULL AND followup_proof_id IS NOT NULL));
ALTER TABLE medicuria_referral.referral_notices DROP CONSTRAINT m16_notice_kind,DROP CONSTRAINT m16_notice_side,DROP CONSTRAINT m16_notice_outside_reply,
 ADD CHECK(kind IN('RECEIVED','INFORMATION_REQUEST','ACCEPTED','DECLINED','REMINDER','URGENT')),
 ADD CHECK(facility_id=CASE WHEN kind IN('REMINDER','URGENT') THEN sender_facility ELSE recipient_facility END);
DROP FUNCTION medicuria_referral.hospital_is_outside(uuid,uuid,uuid);
ALTER TABLE medicuria_referral.receiving_hospitals DROP COLUMN on_medicuria;
COMMIT;
