-- MEDICURIA V1930 (M19, M22): an index for three lists that read and sorted a whole growing table to show their first page.
--  * m19_print_documents: the stored copies, newest first (BillingPrintService). One row for each invoice, receipt or statement printed.
--  * m19_journals: the journal, newest first and by period (BillingService, cash book and ledger prints). One row for each charge and payment.
--  * stock_temperature_readings: the cold chain log, newest first (StockOfficeService).
-- Plain CREATE INDEX IF NOT EXISTS, as in V1655: each build blocks writes to its table until the commit, for a moment on tables of this size.
-- No table, row, constraint, policy or grant is changed. Safe to apply again. Undo: db/undo/U1930__lists_that_sorted_a_whole_table.sql
BEGIN;
SET LOCAL lock_timeout='10s';
CREATE INDEX IF NOT EXISTS m19_print_documents_newest ON medicuria_operations.m19_print_documents (cell_id, facility_id, generated_at DESC, document_id);
CREATE INDEX IF NOT EXISTS m19_journals_newest ON medicuria_operations.m19_journals (cell_id, facility_id, posted_at DESC, journal_id);
CREATE INDEX IF NOT EXISTS stock_temperature_readings_newest ON medicuria_operations.stock_temperature_readings (cell_id, facility_id, recorded_at DESC);
COMMIT;
