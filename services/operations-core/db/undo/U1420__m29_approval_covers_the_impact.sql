-- MEDICURIA U1420 (operations-core) - takes V1420 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Lost: the stamp that says, for each configuration record, whether the records office had to approve its impact. The audit records stay, and so does the
-- saved value of the setting; the earlier service does not read it and asks for the evidence in every case.
-- The migrator's list (medicuria_migrator.applied) still names V1420 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
DROP TRIGGER m29_impact_proof ON medicuria_operations.items;
DROP FUNCTION medicuria_operations.m29_impact_proof();
ALTER TABLE medicuria_operations.items DROP COLUMN impact_proof_required;
COMMIT;
