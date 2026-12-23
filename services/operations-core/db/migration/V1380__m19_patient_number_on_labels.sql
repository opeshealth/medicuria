-- M19 V1380 (owner decision, 23 December 2026): the hospital patient number (SPH-0000123) beside the name on receipts, bills and statements.
-- The number is given by the clinical registry (clinical V1380) and copied with the name by the charge capture worker. Empty until it was copied.
BEGIN;
ALTER TABLE medicuria_operations.m19_patient_labels ADD COLUMN patient_number varchar(26) CHECK(patient_number ~ '^[A-Z0-9]{1,6}-[0-9]{5,19}$');
-- The names already copied get their number when the worker reads them again (its usual refresh); until then the paper shows the name alone.
COMMIT;
