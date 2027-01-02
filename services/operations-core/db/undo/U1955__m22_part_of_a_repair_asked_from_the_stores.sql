-- Undo of V1955. Stops when a request was made by a repair: undoing would lose which repair used the part.
BEGIN;
DO $check$
BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.stock_requests WHERE part_usage_ref IS NOT NULL) THEN RAISE EXCEPTION 'U1955 refused: requests made by repairs exist'; END IF;
END $check$;
DROP INDEX medicuria_operations.stock_requests_part_once;
ALTER TABLE medicuria_operations.stock_requests DROP CONSTRAINT stock_requests_of_a_repair,DROP COLUMN part_usage_ref,DROP COLUMN work_order_ref;
COMMIT;
