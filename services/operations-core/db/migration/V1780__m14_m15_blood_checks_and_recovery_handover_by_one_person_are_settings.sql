-- MEDICURIA V1780 (M14, M15, additive): four checks by a second person that were fixed are the hospital's choice (owner, 27 December 2026).
--  * M15 blood_release_needs_second_person: a unit is released, and a returned unit is decided, by another person than the one who received, tested or returned it.
--  * M15 blood_bedside_needs_second_person: the second check at the bedside is done by another person than the first. Two scans are always needed.
--  * M15 blood_review_needs_second_person: blood given in an emergency, and a transfusion reaction, are reviewed by another person.
--  * M14 recovery_handover_needs_second_person: the patient is received from recovery by another person than the one who hands over.
-- Each ships 1, as before. Switching one off takes a reason and a second person: every M15 setting does (V656), and V1666 covers the M14 one by its name.
-- The rule in force is stamped on the check, the review and the hand-over, always from the setting and never from what the writer sent. A step by one
-- person has its own action in the audit log. Never a setting: a review is always written, a mismatch always stops the bag, the consent, and the receiver who
-- signs for an issued bag is another person than the one who issues it (a hand-over has two sides).
-- Stored rows are not changed. The earlier service keeps working: it refuses the same person in every case. Needs V1326 (hospital_setting). Undo: U1780.
BEGIN;
SET LOCAL lock_timeout='10s';
-- ---------- release of a unit: the V090 guard, line for line, with the setting
CREATE OR REPLACE FUNCTION medicuria_operations.blood_unit_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
DECLARE ok boolean;
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.state<>'RECEIVED' OR NEW.version<>1 OR NEW.storage_code IS NOT NULL OR NEW.last_actor<>NEW.intake_actor THEN
   RAISE EXCEPTION 'blood_unit_intake_state_invalid' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.state IN ('DISCARDED','ADMINISTERED') AND NEW.state IS DISTINCT FROM OLD.state THEN
  RAISE EXCEPTION 'blood_unit_terminal_state' USING ERRCODE='23514'; END IF;
 IF ROW(NEW.unit_id,NEW.cell_id,NEW.facility_id,NEW.unit_ref,NEW.product_code,NEW.group_code,NEW.origin_ref,NEW.collected_at,NEW.received_at,NEW.expires_at,NEW.intake_actor)
    IS DISTINCT FROM
    ROW(OLD.unit_id,OLD.cell_id,OLD.facility_id,OLD.unit_ref,OLD.product_code,OLD.group_code,OLD.origin_ref,OLD.collected_at,OLD.received_at,OLD.expires_at,OLD.intake_actor) THEN
  RAISE EXCEPTION 'blood_unit_identity_immutable' USING ERRCODE='23514'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'blood_unit_version_invalid' USING ERRCODE='23514'; END IF;
 ok := (OLD.state=NEW.state)
  OR (OLD.state='RECEIVED' AND NEW.state IN ('AVAILABLE','QUARANTINED','DISCARDED'))
  OR (OLD.state='QUARANTINED' AND NEW.state='DISCARDED')
  OR (OLD.state='AVAILABLE' AND NEW.state IN ('RESERVED','QUARANTINED','DISCARDED'))
  OR (OLD.state='RESERVED' AND NEW.state IN ('AVAILABLE','ISSUED'))
  OR (OLD.state='ISSUED' AND NEW.state IN ('ADMINISTERED','RETURNED'))
  OR (OLD.state='RETURNED' AND NEW.state IN ('AVAILABLE','DISCARDED'));
 IF NOT ok THEN RAISE EXCEPTION 'blood_unit_illegal_transition' USING ERRCODE='23514'; END IF;
 IF NEW.state IN ('RESERVED','ISSUED','ADMINISTERED') AND OLD.state<>NEW.state AND NEW.expires_at<=clock_timestamp() THEN
  RAISE EXCEPTION 'blood_unit_expired' USING ERRCODE='23514'; END IF;
 IF NEW.state='AVAILABLE' AND OLD.state NOT IN ('AVAILABLE','RESERVED') AND NEW.expires_at<=clock_timestamp() THEN
  RAISE EXCEPTION 'blood_unit_expired' USING ERRCODE='23514'; END IF;
 IF NEW.state='AVAILABLE' AND OLD.state='RECEIVED' AND NOT (medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M15','blood_release_needs_second_person',1)=0) AND (NEW.last_actor=NEW.intake_actor
    OR EXISTS(SELECT 1 FROM medicuria_operations.blood_screening_results r WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.unit_id=NEW.unit_id AND r.recorded_by=NEW.last_actor)) THEN
  RAISE EXCEPTION 'blood_screening_reviewer_not_independent' USING ERRCODE='23514'; END IF;
 NEW.updated_at := clock_timestamp();
 RETURN NEW;
END $g$;

-- ---------- the bedside: the first scan never counts for two; the second one may be of the same person where the hospital says so
ALTER TABLE medicuria_operations.blood_bedside_checks ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
CREATE FUNCTION medicuria_operations.blood_bedside_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='UPDATE' THEN RETURN NEW; END IF;
 NEW.single_person_allowed:=NEW.check_no=2 AND NEW.outcome='PASS' AND medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M15','blood_bedside_needs_second_person',1)=0;
 NEW.single_person_allowed:=COALESCE(NEW.single_person_allowed,false);
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.blood_bedside_person_rule() FROM PUBLIC;
CREATE TRIGGER a_blood_bedside_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.blood_bedside_checks FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_bedside_person_rule();
COMMENT ON COLUMN medicuria_operations.blood_bedside_checks.single_person_allowed IS 'M15 blood_bedside_needs_second_person was 0 at the second check';
DROP INDEX medicuria_operations.blood_bedside_pass_actor;
CREATE UNIQUE INDEX blood_bedside_pass_actor ON medicuria_operations.blood_bedside_checks(cell_id,facility_id,reservation_id,actor_id) WHERE outcome='PASS' AND NOT single_person_allowed;
CREATE OR REPLACE FUNCTION medicuria_operations.blood_unit_safety_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF NEW.state=OLD.state THEN RETURN NEW; END IF;
 IF NEW.state='ISSUED' AND NOT EXISTS(SELECT 1 FROM medicuria_operations.blood_reservations r
    WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.unit_id=NEW.unit_id AND r.status='ISSUED') THEN
  RAISE EXCEPTION 'blood_issue_without_reservation' USING ERRCODE='23514'; END IF;
 IF NEW.state='ADMINISTERED' AND (SELECT CASE WHEN bool_or(c.single_person_allowed) THEN count(*) ELSE count(DISTINCT c.actor_id) END FROM medicuria_operations.blood_bedside_checks c
    JOIN medicuria_operations.blood_reservations r ON r.cell_id=c.cell_id AND r.facility_id=c.facility_id AND r.reservation_id=c.reservation_id
    WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.unit_id=NEW.unit_id AND r.status='ADMINISTERED' AND c.outcome='PASS')<2 THEN
  RAISE EXCEPTION 'blood_administration_requires_two_checks' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $g$;

-- ---------- the review after an emergency release
ALTER TABLE medicuria_operations.blood_emergency_releases ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
CREATE FUNCTION medicuria_operations.blood_emergency_review_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.reviewed_by IS NULL AND NEW.reviewed_by IS NOT NULL THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M15','blood_review_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.blood_emergency_review_person_rule() FROM PUBLIC;
CREATE TRIGGER a_blood_emergency_review_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.blood_emergency_releases FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_emergency_review_person_rule();
COMMENT ON COLUMN medicuria_operations.blood_emergency_releases.single_person_allowed IS 'M15 blood_review_needs_second_person was 0 at the review';
ALTER TABLE medicuria_operations.blood_emergency_releases DROP CONSTRAINT blood_emergency_review_second_person,
 ADD CONSTRAINT blood_emergency_review_second_person CHECK(reviewed_by IS NULL OR reviewed_by<>signed_by OR single_person_allowed);
-- The events keep one row for each step; a review by the person who signed has its own word.
DO $names$ DECLARE n text; BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid='medicuria_operations.blood_emergency_release_events'::regclass AND contype='c' AND position('REVIEWED' IN pg_get_constraintdef(oid))>0;
 EXECUTE format('ALTER TABLE medicuria_operations.blood_emergency_release_events DROP CONSTRAINT %I',n);
END $names$;
ALTER TABLE medicuria_operations.blood_emergency_release_events ADD CONSTRAINT blood_emergency_release_event_action CHECK(action IN('SIGNED','REVIEWED','REVIEWED_ALONE'));

-- ---------- the hand-over from recovery
ALTER TABLE medicuria_operations.m14_handover_requests ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
CREATE FUNCTION medicuria_operations.m14_request_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='UPDATE' THEN RETURN NEW; END IF;
 NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M14','recovery_handover_needs_second_person',1)=0;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m14_request_person_rule() FROM PUBLIC;
CREATE TRIGGER a_m14_request_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m14_handover_requests FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_request_person_rule();
COMMENT ON COLUMN medicuria_operations.m14_handover_requests.single_person_allowed IS 'M14 recovery_handover_needs_second_person was 0 when it was sent';
DO $names$ DECLARE n text; BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid='medicuria_operations.m14_handover_requests'::regclass AND contype='c' AND position('receiver_id <> submitted_by' IN pg_get_constraintdef(oid))>0;
 EXECUTE format('ALTER TABLE medicuria_operations.m14_handover_requests DROP CONSTRAINT %I',n);
END $names$;
ALTER TABLE medicuria_operations.m14_handover_requests ADD CONSTRAINT m14_request_receiver_distinct CHECK(receiver_id<>submitted_by OR single_person_allowed);
CREATE OR REPLACE FUNCTION medicuria_operations.m14_request_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE latest bigint;
BEGIN
 PERFORM 1 FROM medicuria_operations.m14_cases WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND case_id=NEW.case_id AND state='RECOVERY' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'm14_handover_wrong_case_state'; END IF;
 SELECT COALESCE(max(revision),0) INTO latest FROM medicuria_operations.m14_handover_requests
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND case_id=NEW.case_id;
 IF NEW.revision<>latest+1 THEN RAISE EXCEPTION 'm14_stale_handover_request'; END IF;
 -- nobody who has sent this handover may later be named as its receiver, so a colleague cannot route it back to the sender
 IF NOT NEW.single_person_allowed AND EXISTS(SELECT 1 FROM medicuria_operations.m14_handover_requests p WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id
    AND p.case_id=NEW.case_id AND p.submitted_by=NEW.receiver_id) THEN RAISE EXCEPTION 'm14_independent_receiver_required'; END IF;
 IF NOT medicuria_operations.m14_receiver_on_shift(NEW.cell_id,NEW.facility_id,NEW.receiver_id) THEN RAISE EXCEPTION 'm14_receiver_not_on_shift'; END IF;
 RETURN NEW;
END $$;
-- The receipt follows the request it answers (m14_receiver_guard compares them), so it takes the stamp of that request.
ALTER TABLE medicuria_operations.m14_handovers ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
CREATE FUNCTION medicuria_operations.m14_handover_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='UPDATE' THEN RETURN NEW; END IF;
 NEW.single_person_allowed:=EXISTS(SELECT 1 FROM medicuria_operations.m14_handover_requests q WHERE q.cell_id=NEW.cell_id AND q.facility_id=NEW.facility_id
  AND q.case_id=NEW.case_id AND q.request_id=NEW.request_id AND q.single_person_allowed);
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m14_handover_person_rule() FROM PUBLIC;
CREATE TRIGGER a_m14_handover_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m14_handovers FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_handover_person_rule();
ALTER TABLE medicuria_operations.m14_handovers DROP CONSTRAINT m14_handover_receiver_distinct,
 ADD CONSTRAINT m14_handover_receiver_distinct CHECK(receiver_id IS NULL OR receiver_id<>completed_by OR single_person_allowed);
COMMIT;
