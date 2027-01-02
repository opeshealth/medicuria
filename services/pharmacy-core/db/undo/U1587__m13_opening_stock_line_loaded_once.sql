-- Undo of V1587. Run by a person, never by the migrator. No record is lost: the check goes, and the same list saved again adds its quantities again.
-- To allow that on purpose, switch the setting off; this file is not needed for it. The migrator's list (medicuria_migrator.applied) still names V1587
-- afterwards: remove that line by hand, or it will not apply it again. Run it before the undo of V1586, whose function it uses.
BEGIN;
DROP TRIGGER opening_imports_once ON medicuria_pharmacy.opening_imports;
DROP FUNCTION medicuria_pharmacy.guard_opening_import_once();
DROP INDEX medicuria_pharmacy.opening_import_lines_place;
COMMIT;
