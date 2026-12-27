-- MEDICURIA U1691 - takes V1691 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops when one person did both steps: the earlier checks refuse such a row. Remove V1691 from the migrator's list by hand afterwards.
BEGIN;
SET LOCAL lock_timeout='10s';
LOCK TABLE medicuria_operations.blood_requests,medicuria_operations.blood_reservations,medicuria_operations.blood_policy_proposals IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.blood_requests WHERE status IN('ACKNOWLEDGED','REFUSED') AND decided_by=requested_by)
  OR EXISTS(SELECT 1 FROM medicuria_operations.blood_reservations WHERE issue_receiver=issued_by OR ward_received_by=issued_by)
  OR EXISTS(SELECT 1 FROM medicuria_operations.blood_policy_proposals WHERE decided_by=proposed_by) THEN
  RAISE EXCEPTION 'one person did both steps: keep V1691';
 END IF;
END $u$;
DROP TRIGGER a_blood_request_person_rule ON medicuria_operations.blood_requests;
DROP TRIGGER a_blood_handover_person_rule ON medicuria_operations.blood_reservations;
DROP TRIGGER a_blood_policy_person_rule ON medicuria_operations.blood_policy_proposals;
DROP FUNCTION medicuria_operations.blood_request_person_rule();
DROP FUNCTION medicuria_operations.blood_handover_person_rule();
DROP FUNCTION medicuria_operations.blood_policy_person_rule();
ALTER TABLE medicuria_operations.blood_requests DROP CONSTRAINT blood_requests_accepted_by_other, DROP CONSTRAINT blood_requests_refused_by_other,
 ADD CHECK(decided_by IS NULL OR status<>'ACKNOWLEDGED' OR decided_by<>requested_by),
 ADD CONSTRAINT blood_requests_refused_by_other CHECK(status<>'REFUSED' OR (decided_by IS NOT NULL AND decided_by<>requested_by)),
 DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_operations.blood_reservations DROP CONSTRAINT blood_issue_second_person, DROP CONSTRAINT blood_ward_receipt_second_person,
 ADD CHECK(issue_receiver IS NULL OR issue_receiver<>issued_by),
 ADD CONSTRAINT blood_ward_receipt_second_person CHECK(ward_received_by IS NULL OR (issued_by IS NOT NULL AND ward_received_by<>issued_by)),
 DROP COLUMN issue_single_person_allowed, DROP COLUMN ward_single_person_allowed;
ALTER TABLE medicuria_operations.blood_policy_proposals DROP CONSTRAINT blood_policy_second_person,
 ADD CONSTRAINT blood_policy_second_person CHECK(decided_by IS NULL OR decided_by<>proposed_by),
 DROP COLUMN single_person_allowed;
COMMIT;
