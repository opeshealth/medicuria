-- MEDICURIA U1721 (operations-core) - takes V1721 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops while a record one person decided still waits for its next step: the earlier check would refuse that step.
-- Afterwards another person decides in every case again. Lost: the stamps; the records and their audit records stay.
-- NOT VALID: finished records one person decided while the setting allowed it are kept as they are; every new or changed row is checked.
-- The migrator's list (medicuria_migrator.applied) still names V1721 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_operations.stock_donations,medicuria_operations.stock_loans,medicuria_operations.stock_disposals IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.stock_disposals WHERE status='APPROVED' AND approved_by=requested_by) THEN RAISE EXCEPTION 'a disposal one person approved still waits for its completion: keep V1721'; END IF;
END $u$;
DROP TRIGGER a_stock_donation_person_rule ON medicuria_operations.stock_donations;
DROP FUNCTION medicuria_operations.stock_donation_person_rule();
DROP TRIGGER a_stock_loan_person_rule ON medicuria_operations.stock_loans;
DROP FUNCTION medicuria_operations.stock_loan_person_rule();
DROP TRIGGER a_stock_disposal_person_rule ON medicuria_operations.stock_disposals;
DROP FUNCTION medicuria_operations.stock_disposal_person_rule();
ALTER TABLE medicuria_operations.stock_donations
 DROP CONSTRAINT stock_donations_other_person,
 DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_operations.stock_loans
 DROP CONSTRAINT stock_loans_other_person,
 DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_operations.stock_disposals
 DROP CONSTRAINT stock_disposals_other_person,
 DROP CONSTRAINT stock_disposals_completion;
ALTER TABLE medicuria_operations.stock_disposals
 ADD CONSTRAINT stock_disposals_check1 CHECK(approved_by IS NULL OR approved_by<>requested_by) NOT VALID,
 ADD CONSTRAINT stock_disposals_check2 CHECK(status<>'COMPLETED' OR (completed_by IS NOT NULL AND certificate_ref IS NOT NULL
  AND completed_by<>approved_by)) NOT VALID;
ALTER TABLE medicuria_operations.stock_disposals
 DROP COLUMN single_person_allowed,
 DROP COLUMN completion_single_person_allowed;
COMMIT;
