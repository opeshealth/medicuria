-- MEDICURIA U1398 (operations-core) - takes V1398 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Only the two checks go. Stock that V1398 put back under an open recall stays held: closing the recall releases it as usual.
-- The migrator's list (medicuria_migrator.applied) still names V1398 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
DROP TRIGGER m22_recalled_batch_held ON medicuria_operations.stock_balances;
DROP TRIGGER m22_recalled_batch_not_issued ON medicuria_operations.stock_movements;
DROP FUNCTION medicuria_operations.m22_recalled_batch_held();
DROP FUNCTION medicuria_operations.m22_recalled_batch_not_issued();
COMMIT;
