-- M39 cell write fence on the clinical tables created after V1141: V1153 nursing_task_reopen_settings and V1154
-- consultation_display_settings (V1148 already attached its own table). Same idempotent attach call as V1090 and V1141.
-- Without it CellWriteFencePgIntegrationTest finds an unfenced table and a fleet process refuses to start (cell_fence_incomplete).
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
