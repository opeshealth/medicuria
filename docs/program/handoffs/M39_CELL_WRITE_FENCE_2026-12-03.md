# M39 cell write fence

Engineering evidence on synthetic data. Independent clinical, security and operational acceptance is pending.

## Fault
`PgCellFenceLease` had no production caller and clinical-core had no fence table. On PostgreSQL 18.6 with the previous migrations and the documented cell-ingress script, `synqoria_clinical_runtime` committed a new patient while the placement was `FENCED`. The documented lease query also failed for that role (`permission denied`), because `FOR SHARE` needs an UPDATE privilege.

## Design
Clinical writes have no single Java entry point: the scoped connection factory, the longitudinal and triage stores, the outbox dispatcher and the lookup indexer open their own transactions. The one place they all pass is the database. V145 therefore adds a statement trigger to every clinical table. It is the fencing-token pattern (Kleppmann, "How to do distributed locking", 2016), enforced by the resource that is written.

- `m39_cell_write_mode` always holds one row, `STANDALONE` or `FLEET`. Every write locks it `FOR SHARE`.
- In `FLEET` every write also locks the placements of its facility `FOR SHARE` and needs `ACTIVE`, the same cell and the same epoch.
- The epoch comes from the process configuration (`SYNQORIA_CELL_PLACEMENTS`) on each connection. It never comes from the database.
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

## Not covered
- Other services have their own databases and are not fenced by V145.
- The management plane does not deliver FENCE into a cell. The cell operator applies it with the fleet runbook.
- `directory_version` is stored and may not go back, but a process does not declare it. Only the epoch changes when authority moves.
- The per-request signed cell proof (`CellEpochProof.Guard`) is still not part of clinical-core.
- The synthetic composition root has no placement setting. It works only in STANDALONE.
- No real cell was migrated.
