-- M39 cell-local request fence, row security. Apply after V001 in the same database, through the same independently authorized
-- hospital-cell migration runner, as the owner of the two tables. It changes no row and no column and is safe to apply again.
--
-- V001 left both tables without row security and named the roles only in comments. From here on both are ENABLED and FORCED:
--
-- m39_cell_route_fence: one explicit policy, for the owner of the table only. The write fence and the order delivery are SECURITY DEFINER
--   functions of that owner (services/*/db/migration/*__m39_cell_write_fence.sql, *__m39_cell_fence_delivery.sql) and must keep reading and
--   locking these rows; with FORCE they could not without this policy. The policy is created before FORCE is set, in one transaction, so there is
--   no moment in which the fence reads nothing. No service login gets a policy or a grant: every service reaches the fence through those
--   functions only, and medicuria_cell_epoch_worker holds nothing but EXECUTE on the delivery function (R001).
-- m39_cell_proof_replay: no policy. Nothing connects to it today (PgCellFenceLease is not wired into any service), so everybody, the owner
--   included, is refused. A site that wires the lease adds its own authority overlay next to R001, naming the login of that database:
--   INSERT only on the replay table and SELECT only on the fence for the runtime, DELETE of expired entries for a separate clean-up login.
DO $rls$
DECLARE fence_owner name;
BEGIN
 SELECT pg_get_userbyid(c.relowner) INTO STRICT fence_owner FROM pg_class c WHERE c.oid='public.m39_cell_route_fence'::regclass;
 DROP POLICY IF EXISTS m39_cell_route_fence_owner ON public.m39_cell_route_fence;
 EXECUTE format('CREATE POLICY m39_cell_route_fence_owner ON public.m39_cell_route_fence FOR ALL TO %I USING (true) WITH CHECK (true)',fence_owner);
 ALTER TABLE public.m39_cell_route_fence ENABLE ROW LEVEL SECURITY;
 ALTER TABLE public.m39_cell_route_fence FORCE ROW LEVEL SECURITY;
 ALTER TABLE public.m39_cell_proof_replay ENABLE ROW LEVEL SECURITY;
 ALTER TABLE public.m39_cell_proof_replay FORCE ROW LEVEL SECURITY;
 REVOKE ALL ON public.m39_cell_route_fence, public.m39_cell_proof_replay FROM PUBLIC;
END $rls$;
