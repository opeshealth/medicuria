-- V207 created patient_identity_proof_revocations without the M39 cell write fence trigger (V145), so a fleet database refused to start with cell_fence_incomplete.
-- V207 is immutable (registers/migration-sha256-lock.json); attach the fence here exactly as V190 does. The production migrator repeats this after every run.
DO $fence$
BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM public.m39_attach_cell_write_fence(); END IF;
END $fence$;
