-- MEDICURIA U1690 (operations-core) - takes V1690 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops when a request names a product outside the first four or more than 20 units: the earlier checks would refuse every later step of that request.
-- Lost: the stamps and the reasons why a sample was used longer. The requests, the results and the four settings stay; the settings are no longer read.
-- The migrator's list (medicuria_migrator.applied) still names V1690 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_operations.blood_requests, medicuria_operations.blood_lab_results IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.blood_requests WHERE units>20 OR product NOT IN('PACKED_RED_CELLS','WHOLE_BLOOD','PLATELETS','PLASMA')) THEN
  RAISE EXCEPTION 'a blood request uses the choices of V1690: keep V1690'; END IF;
END $u$;
DROP TRIGGER a_blood_lab_sample_validity ON medicuria_operations.blood_lab_results;
DROP FUNCTION medicuria_operations.blood_lab_sample_validity();
ALTER TABLE medicuria_operations.blood_lab_results DROP CONSTRAINT blood_lab_results_sample_validity;
ALTER TABLE medicuria_operations.blood_lab_results DROP COLUMN sample_validity_days, DROP COLUMN sample_validity_enforced, DROP COLUMN past_validity_reason;
DROP TRIGGER a_blood_request_limits ON medicuria_operations.blood_requests;
DROP FUNCTION medicuria_operations.blood_request_limits();
ALTER TABLE medicuria_operations.blood_requests DROP CONSTRAINT blood_requests_product_check;
ALTER TABLE medicuria_operations.blood_requests ADD CONSTRAINT blood_requests_product_check CHECK(product IN('PACKED_RED_CELLS','WHOLE_BLOOD','PLATELETS','PLASMA'));
ALTER TABLE medicuria_operations.blood_requests DROP CONSTRAINT blood_requests_units_check;
ALTER TABLE medicuria_operations.blood_requests ADD CONSTRAINT blood_requests_units_check CHECK(units BETWEEN 1 AND 20);
ALTER TABLE medicuria_operations.blood_requests DROP COLUMN max_units;
COMMIT;
