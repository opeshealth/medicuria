-- MEDICURIA U1650 (operations-core) - takes V1650 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Lost: the mark that says which releases the director decided for want of another person. Who decided stays on the release and in its audit record.
-- The migrator's list (medicuria_migrator.applied) still names V1650 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
DROP TRIGGER mortuary_register_director_rule ON medicuria_operations.mortuary_register_records;
DROP FUNCTION medicuria_operations.mortuary_register_director_rule();
ALTER TABLE medicuria_operations.mortuary_register_records DROP COLUMN authorised_as_director;
COMMIT;
