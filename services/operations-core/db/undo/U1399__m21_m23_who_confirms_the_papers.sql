-- MEDICURIA U1399 (operations-core) - takes V1399 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Lost: the stamp that says, for each record, whether the records office had to confirm its papers. The audit records stay. The saved values of the
-- two settings stay too; the earlier service does not read them and asks for the evidence in every case.
-- The migrator's list (medicuria_migrator.applied) still names V1399 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
DROP TRIGGER records_office_proof ON medicuria_operations.items;
DROP FUNCTION medicuria_operations.records_office_proof();
ALTER TABLE medicuria_operations.items DROP COLUMN records_office_proof_required;
COMMIT;
