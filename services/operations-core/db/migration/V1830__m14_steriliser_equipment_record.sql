-- MEDICURIA V1830 (M14, additive): the equipment record (M23 asset) of a steriliser, chosen by a person and never matched by name.
-- Empty means not linked, which is every machine of today. The link only shows a maintenance hold on the machine; it changes no state and refuses no use.
-- The table grant of V538 (SELECT, INSERT, UPDATE) and its row-level policy already cover the new column.
BEGIN;
ALTER TABLE medicuria_operations.m14_cssd_sterilisers ADD COLUMN asset_ref uuid;
-- An equipment record describes one machine.
CREATE UNIQUE INDEX m14_cssd_steriliser_asset ON medicuria_operations.m14_cssd_sterilisers(cell_id,facility_id,asset_ref) WHERE asset_ref IS NOT NULL;
COMMIT;
