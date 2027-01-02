-- MEDICURIA V1952 (operations-core) - goods sent from one place to another never vanish on the way.
-- A transfer in two steps could only be received whole: goods that arrived short, or never, stayed "in transit" for ever or were received on paper.
--  * the receiver counts what arrived; less than was sent needs a reason of at least 5 letters, and the rest stands again in the place it left, where it is
--    found or written off like any other difference (adjustment, second person). Nobody makes stock disappear by receiving less;
--  * goods on their way can be sent back whole to the place they left (state RETURNED);
--  * at the end of the transaction the movements that come in are exactly what went out.
-- received_quantity stays empty on the transfers stored before this migration: they were received whole.
BEGIN;
ALTER TABLE medicuria_operations.stock_transfers DROP CONSTRAINT stock_transfers_state_check, DROP CONSTRAINT stock_transfers_receive_consistency;
ALTER TABLE medicuria_operations.stock_transfers
 ADD COLUMN received_quantity bigint,
 ADD COLUMN receive_note varchar(500),
 ADD CONSTRAINT stock_transfers_state_check CHECK(state IN('IN_TRANSIT','RECEIVED','RETURNED')),
 ADD CONSTRAINT stock_transfers_receive_consistency CHECK(
   (state='IN_TRANSIT' AND received_by IS NULL AND received_at IS NULL AND received_quantity IS NULL)
   OR (state='RECEIVED' AND (dispatched_by IS NULL OR received_by IS NOT NULL) AND (received_quantity IS NULL OR received_quantity BETWEEN 1 AND quantity))
   OR (state='RETURNED' AND received_by IS NOT NULL AND received_at IS NOT NULL AND received_quantity IS NOT NULL AND received_quantity=0)),
 ADD CONSTRAINT stock_transfers_short_reason CHECK(received_quantity IS NULL OR received_quantity=quantity OR length(btrim(coalesce(receive_note,'')))>=5);
GRANT UPDATE(received_quantity,receive_note) ON medicuria_operations.stock_transfers TO medicuria_operations_runtime;

CREATE FUNCTION medicuria_operations.m22_transfer_arrives_whole() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $f$
DECLARE there bigint; back bigint; came bigint := coalesce(NEW.received_quantity,NEW.quantity);
BEGIN
 SELECT coalesce(sum(m.quantity) FILTER (WHERE m.bin_code=NEW.to_bin),0),coalesce(sum(m.quantity) FILTER (WHERE m.bin_code=NEW.from_bin),0) INTO there,back
  FROM medicuria_operations.stock_movements m WHERE m.cell_id=NEW.cell_id AND m.facility_id=NEW.facility_id AND m.transfer_id=NEW.transfer_id AND m.movement='TRANSFER_IN';
 IF there<>came OR back<>NEW.quantity-came THEN RAISE EXCEPTION 'transfer_not_whole' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m22_transfer_arrives_whole() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER m22_transfer_arrives_whole AFTER UPDATE ON medicuria_operations.stock_transfers DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW WHEN (OLD.state='IN_TRANSIT' AND NEW.state<>'IN_TRANSIT') EXECUTE FUNCTION medicuria_operations.m22_transfer_arrives_whole();
CREATE INDEX stock_transfers_on_the_way ON medicuria_operations.stock_transfers(cell_id,facility_id,item_id) WHERE state='IN_TRANSIT';
COMMIT;
