-- MEDICURIA M13 V575 (additive) - the prescriber is told when the pharmacist records "Not supplied".
-- not_supplied_records is added only, so who was told is written here: one row per record, added once. No row: the message is still to be sent.
-- Records from before this change count as told: nobody gets old messages in one go.
-- Grants, FORCE row security and the scope policy are in runtime-authority R011. Undo: U575; an older service does not read the table.
-- The number follows V574, not V1573: the table it names is made by V570, and some installations of the files go by name.
BEGIN;
CREATE TABLE medicuria_pharmacy.not_supplied_notices(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 record_id uuid NOT NULL,
 told_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,record_id),
 FOREIGN KEY(cell_id,facility_id,record_id) REFERENCES medicuria_pharmacy.not_supplied_records(cell_id,facility_id,record_id)
);
INSERT INTO medicuria_pharmacy.not_supplied_notices(cell_id,facility_id,record_id)
 SELECT cell_id,facility_id,record_id FROM medicuria_pharmacy.not_supplied_records;
CREATE TRIGGER not_supplied_notices_append_only BEFORE UPDATE OR DELETE ON medicuria_pharmacy.not_supplied_notices
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.forbid_mutation();

-- The new table joins the M39 cell write fence, as V570 did for the earlier ones. Idempotent.
DO $fence$
BEGIN
 IF to_regprocedure('medicuria_pharmacy_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_pharmacy_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
