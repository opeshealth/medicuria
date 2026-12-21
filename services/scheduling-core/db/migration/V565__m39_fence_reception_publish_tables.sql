-- M39 cell write fence on the scheduling tables created after V560: V564 reception_publish_settings and
-- reception_publish_setting_versions. Same idempotent attach call as V560; an already fenced table is skipped.
-- Without it the fence coverage check (tools/m39_cell_write_fence/verify_pg18.py) finds unfenced tables.
DO $fence$
BEGIN
 IF to_regprocedure('medicuria_schedule_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_schedule_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
