-- MEDICURIA V1993 (M19): the charges that are still open, for the cashier's unpaid list and the patient debt list.
-- Both lists read only CALCULATED and POSTED charges. Charges already on an invoice stay in the table for ever, and without this index the lists read
-- them all. m19_charges_posted (V1284) covers the POSTED half only and stays.
-- Plain CREATE INDEX IF NOT EXISTS, as in V1930: the build blocks writes to the table until the commit, for a moment on a table of this size.
-- No table, row, constraint, policy or grant is changed. Safe to apply again. Undo: db/undo/U1993__m19_open_charges_of_the_cashier_lists.sql
BEGIN;
SET LOCAL lock_timeout='10s';
CREATE INDEX IF NOT EXISTS m19_charges_open ON medicuria_operations.m19_charges (cell_id, facility_id, account_id) WHERE status IN ('CALCULATED','POSTED');
COMMIT;
