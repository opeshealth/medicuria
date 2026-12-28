-- MEDICURIA U1860 (operations-core) - takes V1860 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Afterwards the database no longer stops the release of a police case without the clearance. No stored row is touched.
-- The migrator's list (medicuria_migrator.applied) still names V1860 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
DROP TRIGGER mortuary_register_police_rule ON medicuria_operations.mortuary_register_records;
DROP FUNCTION medicuria_operations.mortuary_register_police_rule();
COMMIT;
