# M04 production completion - ADT workflow, encounter-to-bed seam, projections

Worker 4, branch `work/w4-m04-adt-2026-11-08`, cut from origin/main `3f142b1`. Engineering evidence only; no hospital or clinical acceptance is implied. Not self-merged.

## What the audit found on main (re-verified)
* Ward/bed/occupancy authority V024/R004 + `BedOccupancyJdbc` + HTTP handler + bed board S04/S05 were merged. `EncounterActions.propose_bed` still stores an opaque `bedId`.
* No census/throughput/length-of-stay, no ward privilege, no admission consent, no against-advice/death/cancellation outcome model, no consumer for the bed outbox events.
* `LongitudinalHttpBoundaryTest` (8 batches), `LongitudinalDurabilityTest` and the historical 60-operation `ClinicalVerticalBatchTest` are main-style programs. Maven only runs `src/it/java`, and `tools/check_longitudinal.sh` ran the 60 batches and the adversarial suite only - the HTTP boundary and durability suites were run by no CI job.

## Implemented
| Area | Files |
| --- | --- |
| Ward privilege + admission consent (append-only evidence) | `V040`, `R040`, `GatedPlacementGuard` |
| Maker-checker outcomes DISCHARGED / LEFT_AGAINST_ADVICE / DECEASED / ADMISSION_CANCELLED | `V041`, `R041`, `AdtWorkflowJdbc` |
| Encounter-to-bed seam | `EncounterAdmissionGateway` (+ `CaseStateGateway`, `FAIL_CLOSED` default), `BedOccupancyJdbc.PlacementGuard` hook |
| Census / throughput / length-of-stay projections | `AdtWorkflowJdbc.census/throughput/lengthOfStay` (read-only, RLS scoped, no patient ids) |
| Bed event consumer | `V042`, `R042`, `BedStateProjectionConsumer` |
| HTTP | `AdtWorkflowHttpHandler` (mount `/api/v1/clinical/adt`), `contracts/openapi/medicuria-m04-adt-workflow-v1.json`, `tests/test_m04_adt_contract.py` |
| Screens (existing routes only) | `apps/web/components/beds/AdtPanel.tsx` (census/throughput/LOS on M04-S04, outcome + consent on M04-S05), BFF policy additions in `apps/web/lib/beds/proxy-policy.ts` |
| CI | `tools/check_longitudinal.sh` now runs the 8 HTTP boundary batches and the durability suite; `m04-longitudinal-ci.yml` runs the new contract test and applies V001-V042 + every R0xx |
| Shared tool | `tools/audit_postgres_migrations.py` needed to allow gaps in migration numbering (reserved per-worker ranges); an identical change landed on main from another worker while this branch was open, so this PR carries no edit to it |

## Design: the encounter-to-bed seam
The bed authority cannot read the AES-GCM case snapshot, so `GatedPlacementGuard` asks an `EncounterAdmissionGateway` for `AdmissionFacts` (stage, admission approved, proposed bed, on leave, discharge authorised - no clinical content). A first placement is allowed only if, inside the placement transaction: the actor holds a live ward `ADMIT` privilege (`TRANSFER` for a transfer); the latest consent evidence is `GRANTED` for the same patient; the aggregate confirms the encounter for that patient is `ACTIVE`, not on leave, with an approved admission and the target bed equal to the bed proposed by `encounter.propose_bed`. Any seam failure is `unavailable` (fail closed). Nothing in `EncounterActions` / `ClinicalCaseCore` changed, so the 60-operation contract is untouched (re-run: 60/60 plus the adversarial suite).

The guard is opt-in on the historical handler constructor (`BedOccupancyHttpHandler(bearer, connections, clock)` = exclusivity only). The production composition must use the 4-argument constructor with `new GatedPlacementGuard(gateway, clock)`.

## Tests actually run (local, Windows, JDK 25.0.5, PostgreSQL 18.6 container, restricted NOBYPASSRLS `medicuria_clinical_runtime`)
* `mvn clean test` in `services/clinical-core`: 97 tests on the rebased tree (a32f028), 0 failures, 0 errors (89 before the rebase = 79 on 3f142b1 + 8 `AdtWorkflowPgIntegrationTest`, +2 `AdtWorkflowHttpPgIntegrationTest`).
* Plain-`javac` legacy lane (what `check_longitudinal.sh` does): 60/60 historical batches, 8/8 HTTP boundary batches, durability 41 assertions, adversarial 35 assertions.
* Python: `tests.test_mega600_registers tests.test_m040506_route_parity tests.test_longitudinal_contract tests.test_m04_bed_contract tests.test_m04_adt_contract` 30/30; `tools/audit_postgres_migrations.py` passes.
* Node: `node --test tests/m01_m04_web.test.mjs` 7/7; `tsc` over BedBoard/AdtPanel/proxy-policy clean. No browser run was made.

## Not done, and why
* **Production wiring of the seam.** `CaseStateGateway` needs a `StateLoader` that reads the decrypted, audit-verified aggregate through `LongitudinalJdbcPersistence`; that adapter has no production OIDC/DB wiring (integration lead, P03). See the dependency list below.
* **Aggregate-side transitions** for against-advice, death and cancellation do not exist in `ClinicalCaseCore`; the outcome table models them as distinct, maker-checker states and ends the bed stay, but clinical eligibility and certification are not decided (fail closed; death certification is M27).
* **Screens S01, S03, S06, S07** (worklist, admission assessment, discharge planning/authorization) need the longitudinal HTTP adapter live; a cursor-based encounter worklist is not possible without a queryable encounter index (the aggregate is encrypted). Not faked.
* Request expiry for unanswered admission requests; discharge reports and printables; cross-facility transfers; browser verification of the new panels; outcome-event consumers and a broker adapter.

## Dependency for the integration lead (also filed as a GitHub issue)
1. Compose `LongitudinalHttpHandler` with a production OIDC `TrustedSessionAdmission` and `LongitudinalJdbcPersistence` on the restricted role (no composition root exists today).
2. Provide `EncounterAdmissionGateway.StateLoader` from that persistence (exact `Scope(tenant, facility, patient, encounter)` match, audit chain verified, decrypting read through the key custody interface) and mount `BedOccupancyHttpHandler` with `GatedPlacementGuard` and `AdtWorkflowHttpHandler` (same gateway) at `/api/v1/clinical` and `/api/v1/clinical/adt`.
3. Provision capabilities in the roster: `bed:manage|assign|read`, `adt:consent:record`, `adt:outcome:propose|confirm|confirm-death`.
4. A queryable, scoped encounter index (id, patient, status, department, clinician, start) for the M04-S01 cursor worklist, since the encrypted snapshot cannot be listed.
5. Set `MEDICURIA_CLINICAL_API_ORIGIN` for the beds BFF so the browser panels reach the ADT routes.
