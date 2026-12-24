-- MEDICURIA U1398 - takes V1398 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again; before U1397.
-- Only the check goes. The column stays: it says from which sheet a result was copied, and the earlier service does not write it.
-- The migrator's list (medicuria_migrator.applied) still names V1398 afterwards. To apply it again, remove that line and drop the column by hand.
BEGIN;
ALTER TABLE lab_results DROP CONSTRAINT IF EXISTS lab_results_paper_sheet;
COMMIT;
