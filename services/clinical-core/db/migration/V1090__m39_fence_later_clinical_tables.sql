-- M39 cell write fence on the clinical tables created after the last attach (V961 medication_review_settings, V962
-- observation_correction_queue, and the V1060-V1062 tables). V145 fences every clinical table; a later table is fenced by calling
-- the attach function again. Idempotent: an already fenced table is skipped.
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
