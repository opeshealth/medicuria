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
