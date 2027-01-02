-- Undo of V1954. Stops while a delivery waits that is not in the average: the earlier service would release it without ever counting it.
BEGIN;
DO $check$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.stock_intake_holds WHERE state='HELD' AND NOT cost_counted) THEN
  RAISE EXCEPTION 'U1954 refused: decide the deliveries that wait for inspection first';
 END IF;
END $check$;
ALTER TABLE medicuria_operations.stock_intake_holds DROP COLUMN cost_counted;
COMMIT;
