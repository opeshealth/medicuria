-- MEDICURIA U1663 (operations-core) - takes V1663 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops when one person asked for and approved a request still waiting for its delivery: the earlier check would refuse the receipt.
-- Afterwards another person answers in every case again, as V1289 asks. Lost: the stamp; the requests and their audit records stay.
-- NOT VALID: finished requests one person answered while the setting allowed it are kept as they are; every new or changed row is checked.
-- The migrator's list (medicuria_migrator.applied) still names V1663 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_operations.stock_request_medicines IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.stock_request_medicines WHERE status='APPROVED' AND decided_by=requested_by) THEN
  RAISE EXCEPTION 'a request one person approved still waits for its delivery: keep V1663'; END IF;
END $u$;
DROP TRIGGER a_stock_request_medicine_person_rule ON medicuria_operations.stock_request_medicines;
DROP FUNCTION medicuria_operations.stock_request_medicine_person_rule();
ALTER TABLE medicuria_operations.stock_request_medicines DROP CONSTRAINT stock_request_medicines_other_person;
ALTER TABLE medicuria_operations.stock_request_medicines ADD CONSTRAINT stock_request_medicines_other_person
 CHECK(decided_by IS NULL OR decided_by<>requested_by) NOT VALID;
ALTER TABLE medicuria_operations.stock_request_medicines DROP COLUMN single_person_allowed;
COMMIT;
