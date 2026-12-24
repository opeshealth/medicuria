-- MEDICURIA V1210 - the M39 cell write fence on imaging_arrival_screenings (V1187 created the table without it). Additive, no row changes.
-- Without the fence a process started for an earlier placement could still write arrival screenings, and a fleet process refuses to start
-- (cell_fence_incomplete). m39_attach_cell_write_fence() covers every clinical table that does not have the trigger yet.
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
