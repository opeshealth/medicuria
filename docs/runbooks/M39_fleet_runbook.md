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

## Fence the clinical database (V145)
The fleet steps above record the migration. They do not reach into a hospital cell. The cell operator fences the cell's clinical database, as the migration owner or a dedicated role with SELECT, INSERT and UPDATE on `public.m39_cell_route_fence` plus a row-security policy for that role. Never give these rights to a runtime role.

- **Standalone hospital:** do nothing. No placement row exists, `m39_cell_write_mode` is `STANDALONE`, and `SYNQORIA_CELL_PLACEMENTS` (`clinicalCore.cellPlacements`) stays empty.
- **Join a fleet (one way):** stop clinical-core, insert one `ACTIVE` row per route and facility with the cell UUID and the current placement epoch, set `SYNQORIA_CELL_PLACEMENTS=route-key=epoch[,...]`, start clinical-core. A process without the setting is refused from the first row onwards.
- **Fence step:** `SET lock_timeout='30s'; UPDATE public.m39_cell_route_fence SET state='FENCED' WHERE route_key='...';` The update returns only after every open clinical write has ended. New writes wait meanwhile and are then refused with `cell_fenced`. On a lock timeout nothing is fenced: find the long transaction, then retry. Record the FENCE evidence only after the update commits.
- **Target cell:** in the copied database set the target cell UUID, the new epoch and directory version and `ACTIVE`, then start the target with the new epoch. A process that still declares the old cell or epoch gets `cell_placement_stale`.
- **Roll back before the switch:** set the source row back to `ACTIVE` at the same epoch. After the switch, fence the target first, then give the source the new epoch and restart it with that epoch.
- **After a migration that adds clinical tables:** end it with `SELECT public.m39_attach_cell_write_fence();`. A fleet process refuses to start (`cell_fence_incomplete`) while `public.m39_unfenced_clinical_tables()` returns a row.

Reads that record an access audit are refused in a fenced cell too, because the audit row is a write. The triggers do not fire for a logical-replication apply worker.

## When a route is refused
`route_unavailable`: the serving cell is not ACTIVE or its last health observation is missing, UNHEALTHY or older than five minutes. Fix the cell or fail over with *routes → switch* (expected epoch required).

## Never
Edit tables by hand (triggers refuse), share a database or credential between cells, or treat a missing health observation as healthy.
