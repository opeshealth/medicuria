-- MEDICURIA V1520 - M08: an as-needed medicine given again before its prescribed interval ended. The nurse is warned and may go on with a reason;
-- the reason stays on the dose and the prescriber reads it on the order. NULL: the interval was over, or the dose is from before this file.
-- Additive: the earlier service works on with it. The table is append-only and its rights cover the new column.
-- Undo: undo/U1520__m08_as_needed_dose_again_early.sql
BEGIN;
ALTER TABLE medication_order_doses ADD COLUMN early_reason text
 CONSTRAINT medication_order_doses_early_reason CHECK (early_reason IS NULL OR (char_length(early_reason) BETWEEN 2 AND 300 AND early_reason = btrim(early_reason) AND early_reason !~ '[[:cntrl:]]'));
COMMENT ON COLUMN medication_order_doses.early_reason IS 'Why an as-needed dose was given out before the prescribed interval since the last dose ended; NULL when it was not early (V1520)';
COMMIT;
