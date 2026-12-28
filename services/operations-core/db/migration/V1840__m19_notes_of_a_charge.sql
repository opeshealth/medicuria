-- MEDICURIA V1840 (M19, additive): the notes a person writes when adding a charge by hand ("Add charge" on the account). The form offered the field, the service refused it.
-- Written once with the charge: m19_charge_guard freezes every column it does not name, so a note is never changed afterwards.
-- The table grant (SELECT, INSERT, UPDATE) and the row-level policy of the charges already cover the new column. Charges of before have no notes.
BEGIN;
ALTER TABLE medicuria_operations.m19_charges ADD COLUMN notes varchar(240) CHECK (notes IS NULL OR btrim(notes)<>'');
COMMIT;
