-- MEDICURIA M16 V563 (additive) - what the two hospitals of a referral tell each other between "Sent" and "Accepted", as drawn (2-doctor, Referrals).
-- Until now only the referring hospital could write about a referral, so "Received" could not be recorded and the receiving hospital could not
-- answer. This adds one append-only list of notices. The referral row, its version, its checks and its proofs are untouched:
--  * RECEIVED, INFORMATION_REQUEST, ACCEPTED, DECLINED are written by the RECEIVING hospital while the referral is SENT;
--  * REMINDER is written by the REFERRING hospital while the referral is SENT; URGENT repeats its audited escalation, so the receiver sees it.
-- ACCEPTED and DECLINED are the receiver's answer only. The referral itself still moves to ACCEPTED or REJECTED only with the issued receiving
-- proof recorded by the referring hospital (V001), exactly as before.
-- referral_version names the sending round: a referral that was refused, reopened and sent again starts with no receipt and no answer.
-- Nothing is transmitted outside the cell. Audit and outbox rows are written in the same transaction by the service.
BEGIN;
CREATE TABLE medicuria_referral.referral_notices(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,          -- the hospital that wrote the notice
 sender_facility uuid NOT NULL,recipient_facility uuid NOT NULL,referral_id uuid NOT NULL,
 referral_version bigint NOT NULL CHECK(referral_version>=1),
 kind varchar(24) NOT NULL CHECK(kind IN('RECEIVED','INFORMATION_REQUEST','ACCEPTED','DECLINED','REMINDER','URGENT')),
 message varchar(1000) CHECK(message IS NULL OR length(btrim(message))>=1),
 level varchar(16) CHECK(level IS NULL OR level IN('URGENT','EMERGENCY')),
 capacity_code varchar(64) CHECK(capacity_code IS NULL OR capacity_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 reason_code varchar(64) CHECK(reason_code IS NULL OR reason_code ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 appointment_at timestamptz,
 recorded_by uuid NOT NULL,recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,sender_facility,referral_id) REFERENCES medicuria_referral.referrals(cell_id,facility_id,id),
 CHECK(sender_facility<>recipient_facility),
 -- each side writes only its own kinds
 CHECK(facility_id=CASE WHEN kind IN('REMINDER','URGENT') THEN sender_facility ELSE recipient_facility END),
 CHECK(kind NOT IN('INFORMATION_REQUEST','DECLINED') OR message IS NOT NULL),
 CHECK((kind='URGENT')=(level IS NOT NULL)),
 CHECK((kind='ACCEPTED')=(appointment_at IS NOT NULL))
);
CREATE INDEX m16_referral_notices_referral ON medicuria_referral.referral_notices(cell_id,sender_facility,referral_id,referral_version,recorded_at);
-- One receipt and one answer per sending round, also when two people press the button together.
CREATE UNIQUE INDEX m16_referral_notices_one_receipt ON medicuria_referral.referral_notices(cell_id,sender_facility,referral_id,referral_version) WHERE kind='RECEIVED';
CREATE UNIQUE INDEX m16_referral_notices_one_answer ON medicuria_referral.referral_notices(cell_id,sender_facility,referral_id,referral_version) WHERE kind IN('ACCEPTED','DECLINED');

-- A notice must name the real referral, its real two hospitals and its present round. The runtime role reads the referral through its own
-- policies here (scope for the referring hospital, received_read for the receiving one), so a referral it may not see is refused.
CREATE FUNCTION medicuria_referral.referral_notice_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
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
CREATE TRIGGER m16_referral_notice_guard BEFORE INSERT ON medicuria_referral.referral_notices
 FOR EACH ROW EXECUTE FUNCTION medicuria_referral.referral_notice_guard();
CREATE TRIGGER m16_referral_notice_immutable BEFORE UPDATE OR DELETE ON medicuria_referral.referral_notices
 FOR EACH ROW EXECUTE FUNCTION medicuria_referral.immutable();
REVOKE ALL ON FUNCTION medicuria_referral.referral_notice_guard() FROM PUBLIC;

ALTER TABLE medicuria_referral.referral_notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_referral.referral_notices FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_referral.referral_notices FROM PUBLIC;
-- Both hospitals of the referral read its notices; each writes only as itself.
CREATE POLICY notice_read ON medicuria_referral.referral_notices FOR SELECT TO medicuria_referral_runtime USING
 (cell_id::text=current_setting('medicuria.cell',true)
  AND current_setting('medicuria.facility',true) IN(sender_facility::text,recipient_facility::text));
CREATE POLICY notice_write ON medicuria_referral.referral_notices FOR INSERT TO medicuria_referral_runtime WITH CHECK
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT ON medicuria_referral.referral_notices TO medicuria_referral_runtime;

-- Setting "Print letter on each row" of the doctor's referral lists: same two-person proposal as the other register settings (V501, V502).
ALTER TABLE medicuria_referral.register_setting_changes DROP CONSTRAINT register_setting_changes_setting_key_check;
ALTER TABLE medicuria_referral.register_setting_changes DROP CONSTRAINT register_setting_changes_value_shape;
ALTER TABLE medicuria_referral.register_setting_changes
 ADD CONSTRAINT register_setting_changes_setting_key_check CHECK(setting_key IN('register_single_person_allowed','urgent_referral_answer_hours','referral_letter_on_each_row')),
 ADD CONSTRAINT register_setting_changes_value_shape CHECK(
  (setting_key IN('register_single_person_allowed','referral_letter_on_each_row') AND value IS NOT NULL AND int_value IS NULL) OR
  (setting_key='urgent_referral_answer_hours' AND value IS NULL AND int_value BETWEEN 1 AND 168));

-- The M39 cell write fence covers the new table as well.
DO $fence$ BEGIN
 IF to_regprocedure('medicuria_referral_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_referral_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
