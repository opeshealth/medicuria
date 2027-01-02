-- MEDICURIA V1954 (operations-core, additive) - the average cost of an item counts accepted goods only.
-- A delivery changed the average the moment it arrived. Goods the inspection then refused left the shelf but not the average. From now on goods that wait for
-- the inspection change it when they are released; refused goods never do. cost_counted says whether a held delivery already stands in the average: true for
-- those that arrived before this migration (a refusal takes them out again), false for new ones until their release.
BEGIN;
ALTER TABLE medicuria_operations.stock_intake_holds ADD COLUMN cost_counted boolean NOT NULL DEFAULT true;
COMMENT ON COLUMN medicuria_operations.stock_intake_holds.cost_counted IS 'This delivery stands in stock_item_costs.weighted_avg_minor';
COMMIT;
