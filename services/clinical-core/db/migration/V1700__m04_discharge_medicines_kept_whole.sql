-- MEDICURIA V1700 (M04, additive): the medicines to take home in the ward's discharge plan may hold 4000 characters (2000 since V822), so a long list is
-- kept whole. The form and the service refuse a longer text with a sentence; nothing is cut. Stored rows all fit. Undo: U1700.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE adt_discharge_plan_lines DROP CONSTRAINT adt_discharge_plan_lines_medicines_check;
ALTER TABLE adt_discharge_plan_lines ADD CONSTRAINT adt_discharge_plan_lines_medicines_check CHECK (length(medicines) <= 4000);
COMMIT;
