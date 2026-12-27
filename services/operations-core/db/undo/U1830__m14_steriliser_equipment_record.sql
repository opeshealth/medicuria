-- Undo of V1830: the links between sterilisers and equipment records are lost; the machines, their tests and the equipment register are untouched.
BEGIN;
DROP INDEX medicuria_operations.m14_cssd_steriliser_asset;
ALTER TABLE medicuria_operations.m14_cssd_sterilisers DROP COLUMN asset_ref;
COMMIT;
