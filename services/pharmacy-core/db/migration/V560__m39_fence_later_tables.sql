-- M39 cell write fence on the tables created after the last attach (V010-V014). The fence (tools/m39_cell_write_fence) covers every
-- table of the data schema; a later table is fenced by calling the attach function again. Idempotent: an already fenced table is skipped.
DO $fence$
BEGIN
 IF to_regprocedure('medicuria_pharmacy_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_pharmacy_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
