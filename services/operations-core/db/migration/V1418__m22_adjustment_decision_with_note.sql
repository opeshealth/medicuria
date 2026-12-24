-- MEDICURIA V1418 (M22, additive): the decision on a stock adjustment keeps the words of the person who decided.
-- Empty for decisions made before this migration and when nobody wrote a note. The V025 guard already refuses any change after the decision.
-- Undo: services/operations-core/db/undo/U1418.
BEGIN;
ALTER TABLE medicuria_operations.stock_adjustments
 ADD COLUMN review_note varchar(500) CHECK(review_note IS NULL OR (length(btrim(review_note))>0 AND state<>'PENDING'));
COMMIT;
