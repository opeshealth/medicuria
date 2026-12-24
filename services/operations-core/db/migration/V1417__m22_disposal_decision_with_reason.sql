-- MEDICURIA V1417 (M22, additive): the decision on a stock disposal keeps its reason and its time.
-- Both stay empty for decisions made before this migration, and decision_note also when nobody wrote a reason.
-- Undo: services/operations-core/db/undo/U1417.
BEGIN;
ALTER TABLE medicuria_operations.stock_disposals
 ADD COLUMN decision_note varchar(500) CHECK(decision_note IS NULL OR length(btrim(decision_note))>0),
 ADD COLUMN decided_at timestamptz;
CREATE INDEX stock_disposals_decided ON medicuria_operations.stock_disposals(cell_id,facility_id,approved_by,decided_at) WHERE decided_at IS NOT NULL;
COMMIT;
