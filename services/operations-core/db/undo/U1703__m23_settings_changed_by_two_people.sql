-- MEDICURIA U1703 (operations-core) - takes V1703 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops while a proposal of another module is still open: nobody could decide it afterwards. NOT VALID: decided ones stay as they are.
-- The migrator's list (medicuria_migrator.applied) still names V1703 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
LOCK TABLE medicuria_operations.facility_setting_proposals IN ACCESS EXCLUSIVE MODE;
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.facility_setting_proposals WHERE status='PROPOSED' AND module_id NOT IN('M14','M15','M25')) THEN
  RAISE EXCEPTION 'a proposed setting still waits for its second person: decide it first'; END IF;
END $u$;
ALTER TABLE medicuria_operations.facility_setting_proposals DROP CONSTRAINT facility_setting_proposals_module_id_check;
ALTER TABLE medicuria_operations.facility_setting_proposals ADD CONSTRAINT facility_setting_proposals_module_id_check CHECK(module_id IN('M14','M15','M25')) NOT VALID;
COMMIT;
