-- MEDICURIA U1401 (operations-core) - takes V1401 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Afterwards a body move is confirmed by another person in every case again, as V940 asks.
-- Lost: the stamp that says, for each move, whether one person was allowed to record and confirm it. The moves and their audit records stay.
-- NOT VALID: moves that one person confirmed while the setting allowed it are kept as they are; every new or changed row is checked.
-- The migrator's list (medicuria_migrator.applied) still names V1401 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
DROP TRIGGER mortuary_register_move_rule ON medicuria_operations.mortuary_register_records;
DROP FUNCTION medicuria_operations.mortuary_register_move_rule();
ALTER TABLE medicuria_operations.mortuary_register_records DROP CONSTRAINT mortuary_register_move_second_person;
ALTER TABLE medicuria_operations.mortuary_register_records ADD CONSTRAINT mortuary_register_records_move_check
 CHECK(kind<>'MOVE' OR status<>'DONE' OR (decided_by IS NOT NULL AND decided_by<>created_by)) NOT VALID;
ALTER TABLE medicuria_operations.mortuary_register_records DROP COLUMN single_person_allowed;
COMMIT;
