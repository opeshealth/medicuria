-- MEDICURIA U1780 - takes V1780 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops when one person did both steps: the earlier checks refuse such a row. Remove V1780 from the migrator's list by hand afterwards.
BEGIN;
SET LOCAL lock_timeout='10s';
LOCK TABLE medicuria_operations.blood_bedside_checks,medicuria_operations.blood_emergency_releases,medicuria_operations.blood_emergency_release_events,medicuria_operations.m14_handover_requests,medicuria_operations.m14_handovers IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.blood_bedside_checks WHERE outcome='PASS' GROUP BY cell_id,facility_id,reservation_id,actor_id HAVING count(*)>1)
  OR EXISTS(SELECT 1 FROM medicuria_operations.blood_emergency_releases WHERE reviewed_by=signed_by) OR EXISTS(SELECT 1 FROM medicuria_operations.blood_emergency_release_events WHERE action='REVIEWED_ALONE')
  OR EXISTS(SELECT 1 FROM medicuria_operations.m14_handover_requests WHERE receiver_id=submitted_by) OR EXISTS(SELECT 1 FROM medicuria_operations.m14_handovers WHERE receiver_id=completed_by) THEN
  RAISE EXCEPTION 'one person did both steps: keep V1780';
 END IF;
END $u$;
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
 IF NEW.state='AVAILABLE' AND OLD.state='RECEIVED' AND (NEW.last_actor=NEW.intake_actor
    OR EXISTS(SELECT 1 FROM medicuria_operations.blood_screening_results r WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.unit_id=NEW.unit_id AND r.recorded_by=NEW.last_actor)) THEN
  RAISE EXCEPTION 'blood_screening_reviewer_not_independent' USING ERRCODE='23514'; END IF;
 NEW.updated_at := clock_timestamp();
 RETURN NEW;
END $g$;
CREATE OR REPLACE FUNCTION medicuria_operations.blood_unit_safety_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF NEW.state=OLD.state THEN RETURN NEW; END IF;
 IF NEW.state='ISSUED' AND NOT EXISTS(SELECT 1 FROM medicuria_operations.blood_reservations r
    WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.unit_id=NEW.unit_id AND r.status='ISSUED') THEN
  RAISE EXCEPTION 'blood_issue_without_reservation' USING ERRCODE='23514'; END IF;
 IF NEW.state='ADMINISTERED' AND (SELECT count(DISTINCT c.actor_id) FROM medicuria_operations.blood_bedside_checks c
    JOIN medicuria_operations.blood_reservations r ON r.cell_id=c.cell_id AND r.facility_id=c.facility_id AND r.reservation_id=c.reservation_id
    WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.unit_id=NEW.unit_id AND r.status='ADMINISTERED' AND c.outcome='PASS')<2 THEN
  RAISE EXCEPTION 'blood_administration_requires_two_checks' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $g$;
CREATE OR REPLACE FUNCTION medicuria_operations.m14_request_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE latest bigint;
BEGIN
 PERFORM 1 FROM medicuria_operations.m14_cases WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND case_id=NEW.case_id AND state='RECOVERY' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'm14_handover_wrong_case_state'; END IF;
 SELECT COALESCE(max(revision),0) INTO latest FROM medicuria_operations.m14_handover_requests
  WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND case_id=NEW.case_id;
 IF NEW.revision<>latest+1 THEN RAISE EXCEPTION 'm14_stale_handover_request'; END IF;
 -- nobody who has sent this handover may later be named as its receiver, so a colleague cannot route it back to the sender
 IF EXISTS(SELECT 1 FROM medicuria_operations.m14_handover_requests p WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id
    AND p.case_id=NEW.case_id AND p.submitted_by=NEW.receiver_id) THEN RAISE EXCEPTION 'm14_independent_receiver_required'; END IF;
 IF NOT medicuria_operations.m14_receiver_on_shift(NEW.cell_id,NEW.facility_id,NEW.receiver_id) THEN RAISE EXCEPTION 'm14_receiver_not_on_shift'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER a_blood_bedside_person_rule ON medicuria_operations.blood_bedside_checks;
DROP FUNCTION medicuria_operations.blood_bedside_person_rule();
DROP INDEX medicuria_operations.blood_bedside_pass_actor;
ALTER TABLE medicuria_operations.blood_bedside_checks DROP COLUMN single_person_allowed;
CREATE UNIQUE INDEX blood_bedside_pass_actor ON medicuria_operations.blood_bedside_checks(cell_id,facility_id,reservation_id,actor_id) WHERE outcome='PASS';
DROP TRIGGER a_blood_emergency_review_person_rule ON medicuria_operations.blood_emergency_releases;
DROP FUNCTION medicuria_operations.blood_emergency_review_person_rule();
ALTER TABLE medicuria_operations.blood_emergency_releases DROP CONSTRAINT blood_emergency_review_second_person;
ALTER TABLE medicuria_operations.blood_emergency_releases DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_operations.blood_emergency_releases ADD CONSTRAINT blood_emergency_review_second_person CHECK(reviewed_by IS NULL OR reviewed_by<>signed_by);
ALTER TABLE medicuria_operations.blood_emergency_release_events DROP CONSTRAINT blood_emergency_release_event_action;
ALTER TABLE medicuria_operations.blood_emergency_release_events ADD CHECK(action IN('SIGNED','REVIEWED'));
DROP TRIGGER a_m14_handover_person_rule ON medicuria_operations.m14_handovers;
DROP FUNCTION medicuria_operations.m14_handover_person_rule();
ALTER TABLE medicuria_operations.m14_handovers DROP CONSTRAINT m14_handover_receiver_distinct;
ALTER TABLE medicuria_operations.m14_handovers DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_operations.m14_handovers ADD CONSTRAINT m14_handover_receiver_distinct CHECK(receiver_id IS NULL OR receiver_id<>completed_by);
DROP TRIGGER a_m14_request_person_rule ON medicuria_operations.m14_handover_requests;
DROP FUNCTION medicuria_operations.m14_request_person_rule();
ALTER TABLE medicuria_operations.m14_handover_requests DROP CONSTRAINT m14_request_receiver_distinct;
ALTER TABLE medicuria_operations.m14_handover_requests DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_operations.m14_handover_requests ADD CHECK(receiver_id<>submitted_by);
-- The four values of the settings may stay: the earlier service does not read them.
COMMIT;
