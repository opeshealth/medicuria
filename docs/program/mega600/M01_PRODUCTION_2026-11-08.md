# M01 production completion - identity lifecycle (second delivery)

Branch `work/claude-m01-prod-2026-11-08`, based on `main` 7bf4eea. Engineering evidence only; no hospital release, Health ID/MPI or clinical acceptance is implied. Not self-merged.

## Already implemented before this delivery
Provisional registration transaction (`RegistrationJdbc`), registration policy/authorization/draft, duplicate-review gate, review-path guard classes, DDL V001-V022, runtime overlay R001 and 12 PostgreSQL tests (earlier MEGA-600 PR).

## Implemented in this delivery
* `V023__m01_identity_lifecycle.sql`: superseded-demographics lineage, identity events (audit + command claim), maker-checker merge requests, and a `patient_master_index` transition guard trigger (keys immutable, revision +1, MERGED terminal, no downgrade from VERIFIED, VERIFIED needs a verification event, MERGED needs an approved request).
* `R003__m01_identity_lifecycle_runtime_scope.sql`: scoped policies and column-level grants for the restricted runtime role; lineage/events are append-only.
* `PatientIdentityJdbc`: demographic update and correction (verified names/birth dates change only by correction), identity verification by a different person, merge request/decision (never automatic, stale-basis refusal), duplicate-candidate lookup, scoped read with lineage, keyset page. Idempotent commands, optimistic revisions, outbox in the same transaction.
* `PatientRegistryHttpHandler`: authenticated HTTP adapter (register, page, read, demographics, identity-verification, merge-requests, decision) with strict JSON, closed field sets and no caller-supplied scope.
* `contracts/openapi/medicuria-m01-patient-registry-v1.json` + `tests/test_m01_registry_contract.py` (route/field parity, mutation check).

## Tests actually run (local, PostgreSQL 18.6, Java 25, restricted NOBYPASSRLS runtime role)
Whole clinical-core suite 48/48: `PatientIdentityPgIntegrationTest` 11, `PatientRegistryHttpPgIntegrationTest` 2, existing registration 12 (two assertions updated because R003 intentionally supersedes the R001 "no status update" rule), longitudinal 23. Registers validator 11/11, contract parity 4/4. CI runs are linked on the PR.

## Not done / external dependencies
* Health ID/MPI integration (M01-17, blocked: no specification or sandbox).
* Guardian/proxy model (consent-law decision), mortality reference (M27), unmerge.
* Index population service and review-queue API for duplicate candidates; outbox dispatcher and inbox.
* P03 verified-session and roster wiring of `PatientRegistryHttpHandler` (integration lead; the handler takes `BearerAdmission` and `Posture`).
* Canonical screens M01-S04..S06 are not connected in this PR (UI work follows against these endpoints); EN/FR and browser checks are unverified.
* Replayed registration commands return 503 (existing `RegistrationJdbc` behaviour), not a replay response.

Checkpoints verified: 13 of 30 (was 8). 30/30 is not claimed.
