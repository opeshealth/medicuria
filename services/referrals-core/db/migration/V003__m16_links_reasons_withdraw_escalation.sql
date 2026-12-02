-- MEDICURIA M16 V003 - reason capture on transitions, set-once encounter/appointment links, WITHDRAWN state, and audited escalations.
-- Additive to V001-V002: the guarded referrals row keeps every existing invariant; links and escalations live in their own FORCE-RLS tables so
-- they never touch the version/audit machinery of the referral row. Safeguards (maker-checker, proofs, consent) are NOT bypassable by anything here.
BEGIN;

-- 1. Reasons on the immutable transition history (nullable: existing transitions carry none).
ALTER TABLE medicuria_referral.transition_events ADD COLUMN reason_code varchar(64) CHECK(reason_code IS NULL OR reason_code ~ '^[A-Z][A-Z0-9_]{1,63}$');

-- 2. WITHDRAWN: the sender retracts an authorized or sent referral before any decision. Terminal.
ALTER TABLE medicuria_referral.referrals DROP CONSTRAINT referrals_status_check;
ALTER TABLE medicuria_referral.referrals ADD CONSTRAINT referrals_status_check
 CHECK(status IN('DRAFT','AUTHORIZED','SENT','ACCEPTED','REJECTED','TRANSFERRED','ATTENDED','CLOSED','CANCELLED','WITHDRAWN'));
CREATE OR REPLACE FUNCTION medicuria_referral.referral_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm16_referral_delete_denied' USING ERRCODE='23514';END IF;
 IF NEW.version<>OLD.version+1 OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.patient_ref,
 NEW.recipient_facility,NEW.reason_code,NEW.summary_sha256,NEW.consent_proof_id,
 NEW.creator_id,NEW.created_at)
 IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.patient_ref,
 OLD.recipient_facility,OLD.reason_code,OLD.summary_sha256,OLD.consent_proof_id,
 OLD.creator_id,OLD.created_at)
 OR NOT(
 (OLD.status='DRAFT' AND NEW.status IN('AUTHORIZED','CANCELLED')) OR
 (OLD.status='AUTHORIZED' AND NEW.status IN('SENT','CANCELLED','WITHDRAWN')) OR
 (OLD.status='SENT' AND NEW.status IN('ACCEPTED','REJECTED','WITHDRAWN')) OR
 (OLD.status='ACCEPTED' AND NEW.status='TRANSFERRED') OR
 (OLD.status='TRANSFERRED' AND NEW.status='ATTENDED') OR
 (OLD.status='ATTENDED' AND NEW.status='CLOSED')
 ) THEN RAISE EXCEPTION 'm16_invalid_referral_transition' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
-- A withdrawal must carry a reason in the immutable history, whatever the caller does.
CREATE FUNCTION medicuria_referral.withdraw_reason_required() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.status='WITHDRAWN' AND NOT EXISTS(SELECT 1 FROM medicuria_referral.transition_events e
   WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.referral_id=NEW.id AND e.version=NEW.version
    AND e.to_status='WITHDRAWN' AND e.reason_code IS NOT NULL)
 THEN RAISE EXCEPTION 'm16_withdraw_reason_required' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE CONSTRAINT TRIGGER m16_withdraw_reason AFTER INSERT OR UPDATE ON medicuria_referral.referrals
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION medicuria_referral.withdraw_reason_required();

-- 3. Set-once links to the sender-side encounter and appointment (opaque ids: those aggregates live in other services).
CREATE TABLE medicuria_referral.referral_links(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,referral_id uuid NOT NULL,
 encounter_ref uuid,appointment_ref uuid,
 linked_by uuid NOT NULL,linked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,referral_id),
 FOREIGN KEY(cell_id,facility_id,referral_id) REFERENCES medicuria_referral.referrals(cell_id,facility_id,id),
 CHECK(encounter_ref IS NOT NULL OR appointment_ref IS NOT NULL)
);

-- 4. Escalations: a visible, audited flag that needs an independent acknowledgement. It bypasses nothing.
CREATE TABLE medicuria_referral.referral_escalations(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,referral_id uuid NOT NULL,
 level varchar(16) NOT NULL CHECK(level IN('URGENT','EMERGENCY')),
 reason_code varchar(64) NOT NULL CHECK(reason_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 raised_by uuid NOT NULL,raised_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 acknowledged_by uuid,acknowledged_at timestamptz,
 FOREIGN KEY(cell_id,facility_id,referral_id) REFERENCES medicuria_referral.referrals(cell_id,facility_id,id),
 CHECK((acknowledged_by IS NULL)=(acknowledged_at IS NULL)),
 CHECK(acknowledged_by IS NULL OR acknowledged_by<>raised_by)
);
CREATE INDEX referral_escalations_open_idx ON medicuria_referral.referral_escalations(cell_id,facility_id,referral_id) WHERE acknowledged_at IS NULL;

CREATE FUNCTION medicuria_referral.link_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'm16_link_immutable' USING ERRCODE='23514';END $f$;
CREATE TRIGGER m16_link_immutable BEFORE UPDATE OR DELETE ON medicuria_referral.referral_links
 FOR EACH ROW EXECUTE FUNCTION medicuria_referral.link_guard();
CREATE FUNCTION medicuria_referral.escalation_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' OR OLD.acknowledged_at IS NOT NULL
  OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.referral_id,NEW.level,NEW.reason_code,NEW.raised_by,NEW.raised_at)
   IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.referral_id,OLD.level,OLD.reason_code,OLD.raised_by,OLD.raised_at)
 THEN RAISE EXCEPTION 'm16_escalation_immutable' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m16_escalation_guard BEFORE UPDATE OR DELETE ON medicuria_referral.referral_escalations
 FOR EACH ROW EXECUTE FUNCTION medicuria_referral.escalation_guard();

DO $policy$ DECLARE tbl text;BEGIN
 FOREACH tbl IN ARRAY ARRAY['referral_links','referral_escalations'] LOOP
  EXECUTE format('ALTER TABLE medicuria_referral.%I ENABLE ROW LEVEL SECURITY',tbl);
  EXECUTE format('ALTER TABLE medicuria_referral.%I FORCE ROW LEVEL SECURITY',tbl);
  EXECUTE format('CREATE POLICY scope ON medicuria_referral.%I USING
  (cell_id::text=current_setting(''medicuria.cell'',true)
   AND facility_id::text=current_setting(''medicuria.facility'',true))
  WITH CHECK(cell_id::text=current_setting(''medicuria.cell'',true)
   AND facility_id::text=current_setting(''medicuria.facility'',true))',tbl);
 END LOOP;
END $policy$;
GRANT SELECT,INSERT ON medicuria_referral.referral_links TO medicuria_referral_runtime;
GRANT SELECT,INSERT ON medicuria_referral.referral_escalations TO medicuria_referral_runtime;
GRANT UPDATE(acknowledged_by,acknowledged_at) ON medicuria_referral.referral_escalations TO medicuria_referral_runtime;
REVOKE ALL ON FUNCTION medicuria_referral.withdraw_reason_required() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_referral.link_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_referral.escalation_guard() FROM PUBLIC;
COMMIT;
