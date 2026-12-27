-- MEDICURIA U1724 (operations-core) - takes V1724 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops while a record one person decided still waits for its next step: the earlier check would refuse that step.
-- Afterwards another person decides in every case again. Lost: the stamps; the records and their audit records stay.
-- NOT VALID: finished records one person decided while the setting allowed it are kept as they are; every new or changed row is checked.
-- The migrator's list (medicuria_migrator.applied) still names V1724 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_operations.stock_requests,medicuria_operations.stock_request_short_deliveries IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.stock_requests WHERE status NOT IN('REJECTED','CANCELLED','RECEIVED') AND (approved_by=requested_by OR head_approved_by=requested_by)) THEN RAISE EXCEPTION 'a request one person approved is not finished: keep V1724'; END IF;
END $u$;
DROP TRIGGER a_stock_request_person_rule ON medicuria_operations.stock_requests;
DROP FUNCTION medicuria_operations.stock_request_person_rule();
DROP TRIGGER a_stock_short_delivery_person_rule ON medicuria_operations.stock_request_short_deliveries;
DROP FUNCTION medicuria_operations.stock_short_delivery_person_rule();
ALTER TABLE medicuria_operations.stock_requests
 DROP CONSTRAINT stock_requests_approver,
 DROP CONSTRAINT stock_requests_refuser,
 DROP CONSTRAINT stock_requests_head;
ALTER TABLE medicuria_operations.stock_requests
 ADD CONSTRAINT stock_requests_other_approver CHECK(approved_by IS NULL OR approved_by<>requested_by) NOT VALID,
 ADD CONSTRAINT stock_requests_other_refuser CHECK(rejected_by IS NULL OR rejected_by<>requested_by) NOT VALID,
 ADD CONSTRAINT stock_requests_other_head CHECK(head_approved_by IS NULL OR head_approved_by<>requested_by) NOT VALID;
ALTER TABLE medicuria_operations.stock_requests
 DROP COLUMN head_single_person_allowed,
 DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_operations.stock_request_short_deliveries
 DROP CONSTRAINT stock_request_short_other_person;
ALTER TABLE medicuria_operations.stock_request_short_deliveries
 ADD CONSTRAINT stock_request_short_other_person CHECK(closed_by IS NULL OR closed_by<>reported_by) NOT VALID,
 DROP COLUMN single_person_allowed;
COMMIT;
