# M04 production completion - ward, bed and occupancy authority

Branch `work/claude-m04-beds-2026-11-08`, **stacked on the M01 production PR** (`work/claude-m01-prod-2026-11-08`) because the bed authority references the patient master index and the V023 merge state. Engineering evidence only; no hospital acceptance is implied. Not self-merged.

## The gap this closes
The source audit confirmed M04-12: `EncounterActions.propose_bed` records a bed id on the encrypted case but says in its own comment that "external bed authority must provide cross-case atomic booking". No ward, bed or occupancy model existed. This delivery is that authority.

## Implemented
* `V024__m04_ward_bed_occupancy.sql`: `ward_units`, `ward_beds`, append-only `bed_assignments` ledger; partial unique indexes make "one active occupant per bed" and "one active bed per encounter" database invariants; a trigger forbids deletes and changes to a stay's identity; FORCE RLS.
* `R004__m04_bed_occupancy_runtime_scope.sql`: scoped policies and least-privilege grants for the restricted runtime role (releases only through the release columns, once).
* `BedOccupancyJdbc`: create ward/bed, assign, atomic transfer (beds locked in id order), release, out-of-service/in-service (refused while occupied), placement lookup, per-ward occupancy. Idempotent by command id, bed revisions and outbox rows in the same transaction. Patients must exist in scope and not be MERGED.
* `BedOccupancyHttpHandler` with `contracts/openapi/medicuria-m04-bed-occupancy-v1.json` and `tests/test_m04_bed_contract.py`.

## Tests actually run (local, PostgreSQL 18.6, Java 25, restricted NOBYPASSRLS runtime role)
Whole clinical-core suite 59/59 including `BedOccupancyPgIntegrationTest` (9) and `BedOccupancyHttpPgIntegrationTest` (2); registers 11/11; contract parity 4/4; migration audit passes. CI runs are linked on the PR.

## Not done / external dependencies
* The encounter id is opaque to the bed authority: binding a placement to an approved admission in the encrypted case aggregate needs an integration seam (integration lead / encounter gateway). Wiring `encounter.propose_bed` to call this authority is not done.
* Census, throughput and length-of-stay projections; ward privilege and admission consent; discharge-summary signing; against-advice/death outcomes; cross-facility transfers.
* Bed-board screen wiring (M04-S02..S07), EN/FR and browser checks are not done.
* P03 verified-session wiring of the handler (the handler takes an injected `BearerAdmission`).

Checkpoints verified for M04: 8 of 30 (was 6). 30/30 is not claimed.

## Bed projection state (3 December 2026)
Cause: production starts without dispatcher credentials, `/health/ready` checked only the keyset and two database pings, and nothing showed staff or monitoring that `bed_state_projection` was not being updated.

* The occupancy and bed-board reads come from the live placement ledger, not from the projection. Both now return `asOf` and `bedProjection` (`state`, `worker`, `pendingChanges`, `lagSeconds`, `lastAppliedAt`) for the caller's facility.
* States: `NOT_RUNNING` (no dispatcher in this process, or stopped), `STALE` (no completed round for 60 s, or a change unapplied for more than 60 s), `CATCHING_UP`, `CURRENT`, `UNKNOWN` (cannot be measured). A dead-lettered change keeps the state stale until a later change of the same bed is applied.
* `/health/ready` carries the same states for the whole cell. Figures are null unless the worker is running, because old figures are not current ones.
* Choice: a late projection does not make the service unready. Placement uses the ledger, its locks and unique indexes; taking the service out of rotation would stop safe clinical writes and would not repair the projection. This follows the usual separation of liveness, readiness and degraded health (Kubernetes probe guidance; health detail as in the IETF health-check response draft). Monitoring should alert when `bedProjection.state` is not `CURRENT` or `CATCHING_UP` for more than one minute.
* R152 lets the runtime role read six identifying columns of the bound facility's `bed` events. It has no access to payloads, dispatch state or other event types. No schema migration is needed.
* M04-S04 and M04-S05 show the feed state and the time of the figures in English and French. Figures older than two minutes are marked as possibly changed. A failed read removes the earlier figures, and Refresh also reloads the bed list.
* The production chart has `bedProjection.enabled`, off by default. Off, the deployment reports `NOT_RUNNING`. On, the provision job makes `medicuria_outbox_dispatcher` a restricted login and clinical-core receives `MEDICURIA_OUTBOX_DB_URL`, `_USER` and `_PASSWORD` (`deploy/production/CLINICAL_OPTIONAL_CONNECTIONS.md`). Not yet run on a cluster.

Tests run locally on PostgreSQL 18.6 and Java 25: `BedProjectionStatusPgIntegrationTest` (pause, resume and catch-up with one occupant per bed; unreachable dispatcher; dead letter; scope and columns), plus the bed, dispatcher and production composition classes. `tests/m04_bed_projection_status.test.mjs` covers the wording. No browser run was made.
