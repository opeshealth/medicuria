# M39 cell write fence

Engineering evidence on synthetic data. Independent clinical, security and operational acceptance is pending.

## Fault
`PgCellFenceLease` had no production caller and clinical-core had no fence table. On PostgreSQL 18.6 with the previous migrations and the documented cell-ingress script, `medicuria_clinical_runtime` committed a new patient while the placement was `FENCED`. The documented lease query also failed for that role (`permission denied`), because `FOR SHARE` needs an UPDATE privilege.

## Design
Clinical writes have no single Java entry point: the scoped connection factory, the longitudinal and triage stores, the outbox dispatcher and the lookup indexer open their own transactions. The one place they all pass is the database. V145 therefore adds a statement trigger to every clinical table. It is the fencing-token pattern (Kleppmann, "How to do distributed locking", 2016), enforced by the resource that is written.

- `m39_cell_write_mode` always holds one row, `STANDALONE` or `FLEET`. Every write locks it `FOR SHARE`.
- In `FLEET` every write also locks the placements of its facility `FOR SHARE` and needs `ACTIVE`, the same cell and the same epoch.
- The epoch comes from the process configuration (`MEDICURIA_CELL_PLACEMENTS`) on each connection. It never comes from the database.
- The trigger function runs as the migration owner. The runtime roles get no privilege on the fence.

| Database | Process declares | Write |
| --- | --- | --- |
| No placement ever provisioned | nothing | allowed (existing single-cell hospitals and the synthetic stack) |
| No placement ever provisioned | a placement | `cell_placement_not_provisioned` |
| Placement ACTIVE | same cell and epoch | allowed |
| Placement ACTIVE | nothing | `cell_placement_undeclared` |
| Placement ACTIVE | another cell or epoch | `cell_placement_stale` |
| Placement FENCED | a placement | `cell_fenced` |
| Facility without a placement in a fleet | a placement | `cell_placement_unknown` |

A writer whose REPEATABLE READ or SERIALIZABLE snapshot is older than the fence gets SQLSTATE 40001.

## Cost
Each clinical write transaction takes a share lock on one shared row, plus one per placement in a fleet. Share locks do not block each other. Throughput under hospital load has not been measured.

## Other service databases
`tools/m39_cell_write_fence` is the single source. `generate.py` writes one migration and one Java declaration per service. `generate.py --check` (also `tests/test_m39_cell_write_fence.py`) fails when a generated file differs, when the V145 rules differ from the template, or when a service database has no fence decision. To change the fence later, add a new template and a new migration number. Never edit a merged migration.

The fence of each service lives in its own schema, `<data schema>_fence`, so service grants and table counts never include it.

| Service | Migration | | Service | Migration |
| --- | --- | --- | --- | --- |
| operations-core | V159 | | offline-sync-core | V005 |
| analytics-core | V007 | | pharmacy-core | V007 |
| analytics-feed | V003 | | portal-core | V116 |
| audit-core | V005 | | privacy-core | V005 |
| audit-relay | V004 | | referrals-core | V005 |
| clinical-content-core | V003 | | scheduling-core | V012 |
| hr-payroll-core | V006 | | specialty-core | V103 |
| insurance-core | V132 | | integration-management-core | V007 |
| nutrition-core | V005 | | clinical-core | V145 (delivery: V158) |

**Not fenced, on purpose:**
- **cell-lifecycle-core:** it is the management plane that performs the move. It holds no hospital data.
- **reliability-core:** incident and recovery evidence must stay recordable while a cell is fenced.
- **identity:** sign-out, grant revocation and emergency access must keep working in a fenced cell. Its schema is applied by a database administrator. Changes made there after the copy are not carried over by the fence. Repeat grant and revocation changes in the target before the switch.
- **staff-signin:** staff sign-in, sign-out, screen lock and device blocks must keep working in a fenced cell, like identity. Credential changes made after the copy are not carried over by the fence; repeat them in the target before the switch.

A table created by any other migration, whichever order it is merged in, is covered when a placement is provisioned, when an order is delivered, and at the end of every production migrator run. Until then a fleet process refuses to start.

## Delivery of the FENCE step
1. The first FENCE call writes one order per database of the source cell and answers 202. The migration stays FROZEN. The list comes from the approved cell configuration (`fence.databases`, comma separated). Without that setting all 18 databases must confirm.
2. The cell epoch worker (`MEDICURIA_FLEET_PROCESS_MODE=cell-epoch-worker`) runs in the cell. It fetches the orders over the same mutual TLS and workload-token path as the edge, calls `m39_deliver_cell_order` and returns the receipt. The receipt exists only when the change committed. A repeated delivery returns the first receipt, and an older order is refused.
3. FENCE completes only when every database confirmed. Until then it answers 409 `cell_fence_pending` with the names. A trigger refuses the state change too.
4. SWITCH orders activation at the new epoch for the target. OBSERVE waits for those confirmations.
5. A rollback before the switch reopens the source at the same epoch. After the switch the target is fenced first, and the source order is offered only after every target database confirmed.

This is a pull design, so the management plane holds no credential for a hospital database. The worker login may only execute the delivery function. The person who ordered a fence cannot confirm it.

## Why `CellEpochProof.Guard` stays out
The design in `M39_EXECUTABLE_CLINICAL_EDGE_2026-11-07.md` allows the Guard only after cell-side mutual TLS and a P03 token. These preconditions are missing:
- No service requires a client certificate on its inbound port, so the proof has no authenticated sender.
- The chart does not deploy edge mode and distributes no proof key. The web application and the service-to-service callers hold no proof, so every one of their requests would be refused.
- The P03 issuer does not issue the `medicuria_route_key` claim. Only `CellEdgeForwarder` and its test use it.
- The Guard needs one transaction around the whole command. clinical-core opens several. Its runtime role also cannot run the Guard's `SELECT ... FOR SHARE`, because PostgreSQL asks for an UPDATE privilege.

The triggers already check cell and epoch in every write transaction. The Guard would add proof of the request path and replay protection. It can be wired once the edge, the keys and the claim exist.

## Not covered
- A manual `routes -> switch` outside a migration sends no order. The operator applies it with the fleet runbook.
- A migration moves one route. Other routes of the same source cell get no order.
- The chart does not deploy the epoch worker. It needs the cell's certificate, workload token and database credentials.
- A network partition can keep a rollback after the switch waiting for the target. That is the closed choice.
- `directory_version` is stored and may not go back, but a process does not declare it. Only the epoch changes when authority moves.
- The synthetic composition root has no placement setting. It works only in STANDALONE.
- No real cell was migrated.
