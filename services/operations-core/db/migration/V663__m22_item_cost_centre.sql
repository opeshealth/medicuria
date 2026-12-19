-- Cost centre (budget category) of a stock item, set in the item settings. "Create requisition for all" on the reorder page raises
-- one requisition per preferred supplier, cost centre and currency; an item without a cost centre is skipped and listed, never guessed.
-- Empty is "not set". The column follows the existing row-level security of stock_item_profiles.
BEGIN;
ALTER TABLE medicuria_operations.stock_item_profiles
 ADD COLUMN cost_centre varchar(160) CHECK(cost_centre IS NULL OR (btrim(cost_centre)<>'' AND cost_centre !~ '[[:cntrl:]]'));
SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
