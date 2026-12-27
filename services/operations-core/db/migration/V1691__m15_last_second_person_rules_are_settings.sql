-- MEDICURIA V1691 (M15, additive): the last three steps of the blood bank that always asked for another person are the hospital's choice (owner, 27 December 2026).
--  * blood_request_answer_needs_second_person: a blood request is accepted or refused by another person than the one who asked.
--  * blood_handover_needs_second_person: the person who takes an issued bag, and the one who signs for it on the ward, is another person than the one who issues it.
--  * blood_lists_need_second_person: a line of the blood bank's own lists (storage, tests, compatibility) is approved by another person than the one who proposed it.
-- Each ships 1, as before. Switching one off takes a reason and a second person, as for every M15 setting (V656, V1666). The rule in force is stamped on the row
-- by the database, never taken from the writer, and the checks read that stamp. Stored rows are not changed; the earlier service still refuses the same person.
-- Needs V1326 (hospital_setting). Grants: none needed. Undo: U1691.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE medicuria_operations.blood_requests ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.blood_requests.single_person_allowed IS 'M15 blood_request_answer_needs_second_person was 0 when the request was answered (V1691)';
CREATE FUNCTION medicuria_operations.blood_request_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF NEW.status IN('ACKNOWLEDGED','REFUSED') AND NEW.status<>OLD.status THEN NEW.single_person_allowed:=COALESCE(medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M15','blood_request_answer_needs_second_person',1)=0,false); END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.blood_request_person_rule() FROM PUBLIC;
CREATE TRIGGER a_blood_request_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.blood_requests FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_request_person_rule();
-- V600 wrote its rule without a name.
DO $names$ DECLARE n text; BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid='medicuria_operations.blood_requests'::regclass AND contype='c'
  AND position('decided_by <> requested_by' IN pg_get_constraintdef(oid))>0 AND position('ACKNOWLEDGED' IN pg_get_constraintdef(oid))>0;
 EXECUTE format('ALTER TABLE medicuria_operations.blood_requests DROP CONSTRAINT %I',n);
END $names$;
ALTER TABLE medicuria_operations.blood_requests DROP CONSTRAINT blood_requests_refused_by_other,
 ADD CONSTRAINT blood_requests_accepted_by_other CHECK(decided_by IS NULL OR status<>'ACKNOWLEDGED' OR decided_by<>requested_by OR single_person_allowed),
 ADD CONSTRAINT blood_requests_refused_by_other CHECK(status<>'REFUSED' OR (decided_by IS NOT NULL AND (decided_by<>requested_by OR single_person_allowed)));

-- The two sides of the hand-over are two moments: each has its own stamp.
ALTER TABLE medicuria_operations.blood_reservations ADD COLUMN issue_single_person_allowed boolean NOT NULL DEFAULT false,
 ADD COLUMN ward_single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.blood_reservations.issue_single_person_allowed IS 'M15 blood_handover_needs_second_person was 0 when the bag was issued (V1691)';
COMMENT ON COLUMN medicuria_operations.blood_reservations.ward_single_person_allowed IS 'M15 blood_handover_needs_second_person was 0 when the bag was signed for on the ward (V1691)';
CREATE FUNCTION medicuria_operations.blood_handover_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.issue_single_person_allowed:=false; NEW.ward_single_person_allowed:=false; RETURN NEW; END IF;
 NEW.issue_single_person_allowed:=OLD.issue_single_person_allowed; NEW.ward_single_person_allowed:=OLD.ward_single_person_allowed;
 IF OLD.issue_receiver IS NULL AND NEW.issue_receiver IS NOT NULL THEN NEW.issue_single_person_allowed:=COALESCE(medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M15','blood_handover_needs_second_person',1)=0,false); END IF;
 IF OLD.ward_received_by IS NULL AND NEW.ward_received_by IS NOT NULL THEN NEW.ward_single_person_allowed:=COALESCE(medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M15','blood_handover_needs_second_person',1)=0,false); END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.blood_handover_person_rule() FROM PUBLIC;
CREATE TRIGGER a_blood_handover_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.blood_reservations FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_handover_person_rule();
DO $names$ DECLARE n text; BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid='medicuria_operations.blood_reservations'::regclass AND contype='c' AND position('issue_receiver <> issued_by' IN pg_get_constraintdef(oid))>0;
 EXECUTE format('ALTER TABLE medicuria_operations.blood_reservations DROP CONSTRAINT %I',n);
END $names$;
ALTER TABLE medicuria_operations.blood_reservations DROP CONSTRAINT blood_ward_receipt_second_person,
 ADD CONSTRAINT blood_issue_second_person CHECK(issue_receiver IS NULL OR issue_receiver<>issued_by OR issue_single_person_allowed),
 ADD CONSTRAINT blood_ward_receipt_second_person CHECK(ward_received_by IS NULL OR (issued_by IS NOT NULL AND (ward_received_by<>issued_by OR ward_single_person_allowed)));

ALTER TABLE medicuria_operations.blood_policy_proposals ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.blood_policy_proposals.single_person_allowed IS 'M15 blood_lists_need_second_person was 0 at the decision (V1691)';
CREATE FUNCTION medicuria_operations.blood_policy_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.decided_by IS NULL AND NEW.decided_by IS NOT NULL THEN NEW.single_person_allowed:=COALESCE(medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M15','blood_lists_need_second_person',1)=0,false); END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.blood_policy_person_rule() FROM PUBLIC;
CREATE TRIGGER a_blood_policy_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.blood_policy_proposals FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_policy_person_rule();
ALTER TABLE medicuria_operations.blood_policy_proposals DROP CONSTRAINT blood_policy_second_person,
 ADD CONSTRAINT blood_policy_second_person CHECK(decided_by IS NULL OR decided_by<>proposed_by OR single_person_allowed);
COMMIT;
