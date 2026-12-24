-- MEDICURIA U1416 (operations-core) - takes V1416 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- No row changes: only the check is removed.
-- The migrator's list (medicuria_migrator.applied) still names V1416 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
DROP TRIGGER gov_delegation_one_at_a_time ON medicuria_operations.gov_delegations;
DROP FUNCTION medicuria_operations.gov_delegation_one_at_a_time();
COMMIT;
