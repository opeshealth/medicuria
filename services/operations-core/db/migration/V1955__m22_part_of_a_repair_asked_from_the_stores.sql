-- MEDICURIA V1955 (operations-core, additive) - a spare part written on a work order asks the stores for it.
-- Until now the part was only a word on the repair: the article stayed on the shelf in the books. The line of the repair now makes an ordinary stock request
-- (setting M22 work_order_part_asks_stores, 1 as shipped); the stores issue it as any other, and that issue is the only time their stock goes down.
-- part_usage_ref is the line of the repair: one request for one line, whatever is sent again.
BEGIN;
ALTER TABLE medicuria_operations.stock_requests
 ADD COLUMN work_order_ref uuid,
 ADD COLUMN part_usage_ref uuid,
 ADD CONSTRAINT stock_requests_of_a_repair CHECK((work_order_ref IS NULL)=(part_usage_ref IS NULL));
CREATE UNIQUE INDEX stock_requests_part_once ON medicuria_operations.stock_requests(cell_id,facility_id,part_usage_ref) WHERE part_usage_ref IS NOT NULL;
COMMENT ON COLUMN medicuria_operations.stock_requests.work_order_ref IS 'M23 work order whose part this request fetches; what arrives is used on that repair at once';
COMMIT;
