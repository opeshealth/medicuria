-- Undo of V1952. Stops while a transfer was received short or sent back: the old rules cannot hold such a row, and no record is thrown away.
BEGIN;
DO $check$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.stock_transfers WHERE state='RETURNED' OR received_quantity<>quantity) THEN
  RAISE EXCEPTION 'U1952 refused: transfers received short or sent back exist';
 END IF;
END $check$;
DROP INDEX medicuria_operations.stock_transfers_on_the_way;
DROP TRIGGER m22_transfer_arrives_whole ON medicuria_operations.stock_transfers;
DROP FUNCTION medicuria_operations.m22_transfer_arrives_whole();
ALTER TABLE medicuria_operations.stock_transfers DROP CONSTRAINT stock_transfers_short_reason, DROP CONSTRAINT stock_transfers_receive_consistency,
 DROP CONSTRAINT stock_transfers_state_check, DROP COLUMN received_quantity, DROP COLUMN receive_note;
ALTER TABLE medicuria_operations.stock_transfers
 ADD CONSTRAINT stock_transfers_state_check CHECK(state IN('IN_TRANSIT','RECEIVED')),
 ADD CONSTRAINT stock_transfers_receive_consistency
   CHECK((state='IN_TRANSIT' AND received_by IS NULL AND received_at IS NULL)
      OR (state='RECEIVED' AND (dispatched_by IS NULL OR received_by IS NOT NULL)));
COMMIT;
