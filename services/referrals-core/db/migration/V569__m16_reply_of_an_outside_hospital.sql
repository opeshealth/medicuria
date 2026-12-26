-- MEDICURIA M16 V569 (additive) - the reply of a hospital that does not use Medicuria.
-- Such a hospital receives nothing by itself: the letter is printed and the hospital is telephoned. Until now its referral could never be answered or
-- closed, because every step after "Sent" needs a proof that only a hospital on Medicuria can be given. Now:
--  * receiving_hospitals.on_medicuria: the administrator says that a hospital uses Medicuria (default no). hospital_is_outside() is the one place that
--    decides: a hospital that is marked, or that ever wrote a notice here itself, is not outside.
--  * referral_notices kind OUTSIDE_REPLY: the referring hospital writes what the outside hospital said, in words and with an outcome. It is append-only
--    like every notice, may be written more than once, and is no acceptance: status, checks and proofs of the referral stay as they are.
--  * a sent referral to an outside hospital may be closed on such a reply. The row names the reply (closed_on_reply); nothing else opens this way.
-- For a hospital on Medicuria every rule of V001, V004 and V566 stays. Nothing is transmitted. Audit and outbox rows are written by the service.
-- Undo: db/undo/U569__m16_reply_of_an_outside_hospital.sql.
BEGIN;
ALTER TABLE medicuria_referral.receiving_hospitals ADD COLUMN on_medicuria boolean NOT NULL DEFAULT false;
GRANT UPDATE(on_medicuria) ON medicuria_referral.receiving_hospitals TO medicuria_referral_runtime;

-- Runs with the rights of the caller, so row-level security applies.
CREATE FUNCTION medicuria_referral.hospital_is_outside(p_cell uuid,p_facility uuid,p_hospital uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT NOT EXISTS(SELECT 1 FROM medicuria_referral.receiving_hospitals h WHERE h.cell_id=p_cell AND h.facility_id=p_facility AND h.hospital_id=p_hospital AND h.on_medicuria)
  AND NOT EXISTS(SELECT 1 FROM medicuria_referral.referral_notices n WHERE n.cell_id=p_cell AND n.sender_facility=p_facility AND n.facility_id=p_hospital)
$f$;
REVOKE ALL ON FUNCTION medicuria_referral.hospital_is_outside(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_referral.hospital_is_outside(uuid,uuid,uuid) TO medicuria_referral_runtime;

-- The V563 checks have generated names: find each by what it says, and stop if it is not there exactly once.
DO $d$ DECLARE says text;names text[];BEGIN
 FOREACH says IN ARRAY ARRAY['''RECEIVED''','CASE'] LOOP
  SELECT array_agg(conname::text) INTO names FROM pg_constraint WHERE conrelid='medicuria_referral.referral_notices'::regclass AND contype='c' AND position(says IN pg_get_constraintdef(oid))>0;
  IF names IS NULL OR cardinality(names)<>1 THEN RAISE EXCEPTION 'expected one notice check with "%", found %',says,names;END IF;
  EXECUTE format('ALTER TABLE medicuria_referral.referral_notices DROP CONSTRAINT %I',names[1]);
 END LOOP;
END $d$;
ALTER TABLE medicuria_referral.referral_notices
 ADD CONSTRAINT m16_notice_kind CHECK(kind IN('RECEIVED','INFORMATION_REQUEST','ACCEPTED','DECLINED','REMINDER','URGENT','OUTSIDE_REPLY')),
 ADD CONSTRAINT m16_notice_side CHECK(facility_id=CASE WHEN kind IN('REMINDER','URGENT','OUTSIDE_REPLY') THEN sender_facility ELSE recipient_facility END),
 ADD CONSTRAINT m16_notice_outside_reply CHECK(kind<>'OUTSIDE_REPLY' OR (message IS NOT NULL AND reason_code IS NOT NULL));

-- V563, plus: a reply is written for an outside hospital only.
CREATE OR REPLACE FUNCTION medicuria_referral.referral_notice_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE r record;
BEGIN
 SELECT recipient_facility,status,version INTO r FROM medicuria_referral.referrals
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.sender_facility AND id=NEW.referral_id;
 IF NOT FOUND OR r.recipient_facility<>NEW.recipient_facility OR r.version<>NEW.referral_version
 THEN RAISE EXCEPTION 'm16_notice_referral_mismatch' USING ERRCODE='23514';END IF;
 IF r.status<>'SENT' AND NOT(NEW.kind='URGENT' AND r.status IN('ACCEPTED','TRANSFERRED','ATTENDED'))
 THEN RAISE EXCEPTION 'm16_notice_wrong_state' USING ERRCODE='23514';END IF;
 IF NEW.kind='OUTSIDE_REPLY' AND NOT medicuria_referral.hospital_is_outside(NEW.cell_id,NEW.sender_facility,NEW.recipient_facility)
 THEN RAISE EXCEPTION 'm16_reply_hospital_on_medicuria' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;

-- The four V001 checks that ask a closed referral for its proofs and its attendance: a referral closed on a reply has none, and names the reply.
ALTER TABLE medicuria_referral.referrals ADD COLUMN closed_on_reply uuid;
DO $d$ DECLARE says text;names text[];BEGIN
 FOREACH says IN ARRAY ARRAY['receiving_proof_id IS NOT NULL','handover_proof_id IS NOT NULL','attended_at IS NOT NULL','followup_proof_id IS NOT NULL'] LOOP
  SELECT array_agg(conname::text) INTO names FROM pg_constraint WHERE conrelid='medicuria_referral.referrals'::regclass AND contype='c' AND position(says IN pg_get_constraintdef(oid))>0;
  IF names IS NULL OR cardinality(names)<>1 THEN RAISE EXCEPTION 'expected one check with "%", found %',says,names;END IF;
  EXECUTE format('ALTER TABLE medicuria_referral.referrals DROP CONSTRAINT %I',names[1]);
 END LOOP;
END $d$;
ALTER TABLE medicuria_referral.referrals
 ADD CONSTRAINT referrals_receiving_proof CHECK(status NOT IN('ACCEPTED','REJECTED','TRANSFERRED','ATTENDED','CLOSED') OR receiving_proof_id IS NOT NULL OR closed_on_reply IS NOT NULL),
 ADD CONSTRAINT referrals_handover_proof CHECK(status NOT IN('TRANSFERRED','ATTENDED','CLOSED') OR handover_proof_id IS NOT NULL OR closed_on_reply IS NOT NULL),
 ADD CONSTRAINT referrals_attended CHECK(status NOT IN('ATTENDED','CLOSED') OR attended_at IS NOT NULL OR closed_on_reply IS NOT NULL),
 ADD CONSTRAINT referrals_closed CHECK(status<>'CLOSED' OR (closed_at IS NOT NULL AND (followup_proof_id IS NOT NULL OR closed_on_reply IS NOT NULL))),
 ADD CONSTRAINT referrals_reply_only_closed CHECK(closed_on_reply IS NULL OR status='CLOSED');

-- V004, plus: SENT to CLOSED, only on a reply of this sending round and only for an outside hospital; the reply is named in no other step.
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
 (OLD.status='SENT' AND NEW.status='CLOSED' AND NEW.closed_on_reply IS NOT NULL) OR
 (OLD.status='REJECTED' AND NEW.status IN('DRAFT','WITHDRAWN')) OR
 (OLD.status='ACCEPTED' AND NEW.status='TRANSFERRED') OR
 (OLD.status='TRANSFERRED' AND NEW.status='ATTENDED') OR
 (OLD.status='ATTENDED' AND NEW.status='CLOSED')
 ) THEN RAISE EXCEPTION 'm16_invalid_referral_transition' USING ERRCODE='23514';END IF;
 IF NEW.closed_on_reply IS NOT NULL AND (OLD.status<>'SENT' OR NOT EXISTS(SELECT 1 FROM medicuria_referral.referral_notices n
   WHERE n.id=NEW.closed_on_reply AND n.cell_id=NEW.cell_id AND n.sender_facility=NEW.facility_id AND n.referral_id=NEW.id
    AND n.referral_version=OLD.version AND n.kind='OUTSIDE_REPLY')
  OR NOT medicuria_referral.hospital_is_outside(NEW.cell_id,NEW.facility_id,NEW.recipient_facility))
 THEN RAISE EXCEPTION 'm16_reply_required' USING ERRCODE='23514';END IF;
 -- Reopening must clear the earlier approvals, so the referral cannot be re-sent on a stale authorization.
 IF OLD.status='REJECTED' AND NEW.status='DRAFT' AND (NEW.reopened_by IS NULL OR NEW.authorized_by IS NOT NULL
  OR NEW.sent_by IS NOT NULL OR NEW.acceptance_actor IS NOT NULL OR NEW.receiving_proof_id IS NOT NULL
  OR NEW.decision IS NOT NULL OR NEW.decision_at IS NOT NULL)
 THEN RAISE EXCEPTION 'm16_reopen_must_reset_approvals' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
COMMIT;
