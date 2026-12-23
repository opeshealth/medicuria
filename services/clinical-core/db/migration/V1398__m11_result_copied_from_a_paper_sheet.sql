-- MEDICURIA V1398 - M11: a result written on paper during a power cut keeps the number of its sheet (finding HND-16, 23 December 2026).
-- The real time of the measurement already has its column (observed_at); entered_at says when it was typed. What was missing is where it was copied from,
-- as triage, notes and vital signs already say. Only a person copies from paper: a message of an analyser never carries a sheet number.
-- The runtime role may insert the column (table-wide INSERT, R092) and may not update it (it updates named columns only), so it stays as entered.
-- The earlier service keeps running: it does not write the column. Rollback: services/clinical-core/db/undo/U1398.
BEGIN;
ALTER TABLE lab_results ADD COLUMN paper_sheet text
 CONSTRAINT lab_results_paper_sheet CHECK (paper_sheet IS NULL OR (length(btrim(paper_sheet)) BETWEEN 1 AND 60 AND source = 'MANUAL_ENTRY'));
COMMENT ON COLUMN lab_results.paper_sheet IS 'Number of the paper sheet this result was copied from (V1398); empty when it was typed directly';
COMMIT;
