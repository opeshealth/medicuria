-- MEDICURIA U1727 (operations-core) - takes V1727 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- The rule stays in the service of that time; the database has no check of its own any more, as before V1727.
-- Afterwards another person decides in every case again. Lost: the stamps; the records and their audit records stay.
-- The migrator's list (medicuria_migrator.applied) still names V1727 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
DROP TRIGGER a_m21_receiver_is_orderer ON medicuria_operations.procurement_receipt_lines;
DROP FUNCTION medicuria_operations.m21_receiver_is_orderer();
DROP TRIGGER a_m21_receipt_person_rule ON medicuria_operations.procurement_receipts;
DROP FUNCTION medicuria_operations.m21_receipt_person_rule();
ALTER TABLE medicuria_operations.procurement_receipts
 DROP COLUMN single_person_allowed;
COMMIT;
