# M39 fleet control plane — operations runbook (engineering draft)

Not operationally accepted. Rehearse every procedure in a disposable environment. No step here creates infrastructure; executors do, and report back.

## Provision a tenant
1. Request (requester) → Approve (a different person) → run the external executor → record its result: *OK* creates the tenant and a PROVISIONING cell; *failed* records the failure code and creates nothing.
2. Qualification screen: start, record the eight checks with evidence references, complete (a different person). Only then can the cell be set ACTIVE.
3. Before the cell has ever served traffic, *Roll back* retires it. After that, rollback is refused (`irreversible`).

## Release to the fleet
Create manifest (digest + schema range) → approve (different person) → start rollout with a canary stage and the remaining cells. Record deployment evidence per cell (the reported digest must equal the manifest). Wait for post-deployment HEALTHY observations, then advance. A failed deployment or an UNHEALTHY report from a deployed cell stops the rollout; stopped rollouts are final — start a new one.

## Migrate a cell
Plan (source ACTIVE, target QUALIFIED, same tenant, residency respected) → Copy → Catch up (lag ≤ 5 s) → Freeze → Fence → Verify (digests equal) → **Switch (approver ≠ planner, current epoch)** → Observe → Retire (target must report HEALTHY after the switch).
Rollback: before the switch it restores the source to ACTIVE. After the switch it needs an approver and reverses the route with a new epoch. After *Retire* nothing can be rolled back.

## Deliver the fence to the cell
1. In every fenced database of the cell create the login `medicuria_cell_epoch_worker` (LOGIN NOINHERIT, no other attribute) and apply `services/cell-lifecycle-core/db/cell-ingress/R001__cell_epoch_worker_authority.sql` as the migration owner.
2. Give the worker a workload token with only `m39:fence_report`, the tenant scope of the cell and the claim `medicuria_fence_cell` set to the ID of this exact hospital cell. The token of another cell, also of the same tenant, is refused with `cell_scope_denied`, by the service and by the database. A token with a second permission or without the claim is refused with `grant_denied`.
3. Start the cell-lifecycle-core image in the cell with `MEDICURIA_FLEET_PROCESS_MODE=cell-epoch-worker` and `MEDICURIA_M39_EPOCH_WORKER_CONFIG`, a JSON file with `cellId`, `controlPlaneUrl`, `controlPlaneHost`, `workloadTokenFile`, `clientP12`, `clientPassFile`, `trustP12`, `trustPassFile` and `databases` (`name`, `jdbcUrl`, `passwordFile`).
4. If the cell does not run all 18 databases, approve a cell configuration with `fence.databases` before the freeze. It cannot change during a migration. Name every database the cell runs, because a database that is not named is not fenced.
5. Run *Fence* once to send the orders and again when the page shows no waiting database. The worker log names a database that did not confirm (`database_refused_55P03` means a long write transaction blocks the fence).
6. After *Switch* start the target processes with the new epoch, then run *Observe*. After a rollback behind the switch start the source processes with its new epoch.

If a cell cannot be reached, the migration waits or is rolled back. Only an administrator of that database can apply the waiting order by hand, with the values of the order. Never confirm an order that was not applied.

## Fence a database by hand (V145 and the service fences)
Each other service has the same tables in `<data schema>_fence`, for example `medicuria_operations_fence`. Joining a fleet (below) is done in every fenced database of the cell. The chart passes `clinicalCore.cellPlacements` to all of them. The cell operator fences a database by hand, as the migration owner or a dedicated role with SELECT, INSERT and UPDATE on `public.m39_cell_route_fence` plus a row-security policy for that role. Never give these rights to a runtime role.

- **Standalone hospital:** do nothing. No placement row exists, `m39_cell_write_mode` is `STANDALONE`, and `MEDICURIA_CELL_PLACEMENTS` (`clinicalCore.cellPlacements`) stays empty.
- **Join a fleet (one way):** stop clinical-core, insert one `ACTIVE` row per route and facility with the cell UUID and the current placement epoch, set `MEDICURIA_CELL_PLACEMENTS=route-key=epoch[,...]`, start clinical-core. A process without the setting is refused from the first row onwards.
- **Fence step:** `SET lock_timeout='30s'; UPDATE public.m39_cell_route_fence SET state='FENCED' WHERE route_key='...';` The update returns only after every open clinical write has ended. New writes wait meanwhile and are then refused with `cell_fenced`. On a lock timeout nothing is fenced: find the long transaction, then retry. Record the FENCE evidence only after the update commits.
- **Target cell:** in the copied database set the target cell UUID, the new epoch and directory version and `ACTIVE`, then start the target with the new epoch. A process that still declares the old cell or epoch gets `cell_placement_stale`.
- **Roll back before the switch:** set the source row back to `ACTIVE` at the same epoch. After the switch, fence the target first, then give the source the new epoch and restart it with that epoch.
- **After a migration that adds clinical tables:** end it with `SELECT public.m39_attach_cell_write_fence();`. A fleet process refuses to start (`cell_fence_incomplete`) while `public.m39_unfenced_clinical_tables()` returns a row.

Reads that record an access audit are refused in a fenced cell too, because the audit row is a write. The triggers do not fire for a logical-replication apply worker.

## When a route is refused
`route_unavailable`: the serving cell is not ACTIVE or its last health observation is missing, UNHEALTHY or older than five minutes. Fix the cell or fail over with *routes → switch* (expected epoch required).

## Never
Edit tables by hand (triggers refuse), share a database or credential between cells, or treat a missing health observation as healthy.
