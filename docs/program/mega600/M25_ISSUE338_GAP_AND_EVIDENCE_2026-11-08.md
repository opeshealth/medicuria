# M25 Transport and ambulance coordination - Issue #338 gap and evidence (2026-11-08)

Engineering evidence only. No clinical, security, operational or production acceptance is claimed, nothing here is "ready", and every row in `registers/acceptance/modules/M25.json` stays `unverified` until an independent reviewer attaches evidence in the register's format. Synthetic data only; the Opesware VPS was not accessed.

* Worker: M25 (operations-core). Branch `w11/m25-issue338`, cut from origin/main `97632500`.
* PR / head SHA: filled in the PR body (a document cannot contain the SHA of the commit that contains it).
* Recovered, not rebuilt: M25 telemetry (#167/V017), event/cost/dispatch response (V019), transfer proofs + dispatch board (#214, V035), exceptions/escalation/cancel after dispatch (#263, V036), `TransportActionsPanel`/`TransportBoardPanel`, `medicuria-operations-m25-transport-v1.json`, `ShiftAuthorityFeed`, `GpsProviderAdapter.unconfigured()`.

## (a) Requirement map (registers/acceptance/specifications/M25.json, 23 items)

Status meaning: `engineering-evidenced` = implemented and covered by a passing test listed here (still unverified in the register until independent review); `partial` = implemented in part, remainder stated; `blocked` = cannot be done safely without an external input.

| Requirement | Source | Test | Status |
|---|---|---|---|
| M25-SPEC-LIFECYCLE requested > assigned > dispatched > arrived > completed; cancel/escalate; handover | `domain/ModuleCatalog.java` (M25 block), `OperationsDomainEffects`, `TransportHandoverGuard`, `TransportExceptionGuard`, V004 `unique_active_vehicle_dispatch`, V035, V036 | `TransportLifecyclePgTest` (new, 6), `TransportHandoverPgTest`, `TransportExceptionPgTest`, `OperationsBusinessPgIntegrationTest` | engineering-evidenced |
| M25-UX-PERSONAS dispatcher; ambulance team | capabilities `m25:*` in `ModuleCatalog`, `TransportService` (`m25:respond`, `m25:track`, `m25:cost`) | wrong-role cases in `TransportLifecyclePgTest`, `TransportPgTest` | partial: capability model exists; the grant-to-persona writer is platform P03 / M24 (not here) |
| M25-UX-WORKFLOW request, assign, dispatch, travel, receive, close; stale location exposed | `TransportTrackingService.latestPositions` (CURRENT/STALE/NO_FIX), `TransportBoardService` | `TransportTrackingPgTest` (5), `TransportLifecyclePgTest.fullLifecycle...` | engineering-evidenced |
| M25-S01-FIELDS requests, urgency, vehicles, crew, availability, position timestamp | `TransportBoardService`, `TransportBoardPanel` | `TransportHandoverPgTest.timeline...`, `TransportTrackingPgTest.theDispatchBoard...`, `tests/m25_dispatch_board_frontend.test.mjs` | partial: crew = one driver reference; no multi-member crew model in the spec'd data |
| M25-S01-ACTION Assign transport | `ASSIGN` transition + `vehicle_driver_qualified` evidence; generic `OperationsWorkbench` on M25-S01 | `TransportLifecyclePgTest` (assign, race for one vehicle), `OperationsBusinessPgIntegrationTest` | engineering-evidenced (API; the form is the shared workbench) |
| M25-S02-FIELDS patient, pickup, destination, clinical needs, time, requester | trip fields `title, originRef, destinationRef, requestPriority, description, transferKind, consentRef, receivingFacilityRef`; requester = `created_by` | field allow-list tests (`SevenModuleWorkflowTest`) | partial: no patient identifier and no structured clinical needs are stored (deliberate; see section (e) patient-safety linkage) |
| M25-S02-ACTION Submit transport request | `create` TRIP -> `REQUESTED` | `TransportLifecyclePgTest`, `OperationsBusinessPgIntegrationTest` | engineering-evidenced |
| M25-S03-FIELDS vehicle, crew, route, equipment checks, receiving site | `vehicleRef, driverRef, originRef, destinationRef, inspectionRef`, qualification evidence, `receivingFacilityRef` | `TransportPgTest`, `TransportHandoverPgTest` | partial: no route/ETA planning (needs a mapping provider; none exists) |
| M25-S03-ACTION Dispatch assigned vehicle | `DISPATCH` transition, `respondToDispatch`, `TransportActionsPanel` | `TransportLifecyclePgTest` (single winner, wrong role, illegal states), `TransportPgTest` | engineering-evidenced |
| M25-S04-FIELDS departure, arrival, events, care notes, receiver, acknowledgement | `transport_trip_events`, `handoverRef`, proofs `RECEIVING_FACILITY_ACCEPTANCE` / `PATIENT_TRANSFER_CONSENT` | `TransportPgTest.tripEvents...`, `TransportHandoverPgTest` | partial: care notes are deliberately not stored by this service (clinical content) |
| M25-S04-ACTION Complete handover | `HANDOVER` (+ `TransportHandoverGuard`) then `COMPLETE` | `TransportHandoverPgTest` (4), `TransportLifecyclePgTest` | engineering-evidenced |
| M25-S05-FIELDS trip timeline, delays, cancellations, vehicle issues, escalations | `GET .../trips/{id}/timeline`, `transport_exceptions` kinds | `TransportExceptionPgTest` (5), `TransportHandoverPgTest.timeline...` | engineering-evidenced |
| M25-S05-ACTION Record exception resolution | `POST .../exceptions/{id}/resolve` (maker-checker in service and DB trigger), `TransportActionsPanel` | `TransportExceptionPgTest` incl. two simultaneous resolvers | engineering-evidenced |
| M25-UX01 scope (screen IDs, fields, transitions) | five canonical screens mounted on existing routes | `tests/m25_dispatch_board_frontend.test.mjs`, `tests/ops_proxy_extension_slots.test.mjs` | partial |
| M25-UX02 contracts | `contracts/openapi/medicuria-operations-m25-transport-v1.json` (now 12 operations incl. telemetry seam) | `tests/test_m25_transport_openapi_parity.py` (6) | partial: no clinically reviewed field dictionary / code systems |
| M25-UX03 visual, UX04 responsive | shared workbench; WCAG audit states at 320/768/1280 | `docs/certification/WCAG_AUDIT_2026-11-08.md` (M25-S01..S05, 0 findings, automated) | partial: no designer review |
| M25-UX05 accessibility | same audit (axe-core + keyboard probes) | same | partial: no assistive-technology testing |
| M25-UX06 localization | workbench EN/FR switch; M25 board/action panels have EN text only | none for panel text | partial / open: PR #332 (EN/FR for ops panels) is the owner of this; not duplicated here |
| M25-UX07 workflow (cancel, denied, stale, retry, offline) | cancel/exception/stale-version paths | `TransportLifecyclePgTest`, `TransportExceptionPgTest` | partial: offline path not exercised |
| M25-UX08 security | verified-JWT scope only, forced RLS, allow-listed BFF, redacted board | cross-facility/cell + wrong-role + forged-scope tests; `ops_proxy_extension_slots.test.mjs` | partial: no external penetration test |
| M25-UX09 clinical safety | n/a | none | blocked: needs qualified clinical review |
| M25-UX10 operations (real API, performance, outage) | real PostgreSQL 18.6 tests | PG tests below | partial: no load/outage/recovery test |

Denominator: 23 items. Engineering-evidenced 8 (LIFECYCLE, WORKFLOW, S01-ACTION, S02-ACTION, S03-ACTION, S04-ACTION, S05-FIELDS, S05-ACTION). Partial 14. Blocked 1 (UX09). Verified in the register: 0 of 23 (none moved; requires independent reviewer evidence).

## Decisions on the remaining candidate gaps

* ESCALATE only from DISPATCHED: kept. The spec says only "cancellation/escalation" and names no escalation source states; inventing ARRIVED/ASSIGNED escalation would add an unauthorized lifecycle edge. `TransportLifecyclePgTest` now pins ESCALATE as refused from ASSIGNED, ARRIVED and COMPLETED, so a change is deliberate. A product decision is needed to widen it.
* Live GPS: no vendor, contract or credentials exist, so it stays fail-closed (`GpsProviderAdapter.unconfigured()` throws `gps_provider_not_configured`). The ingest seam existed in code and `docs/M25_VEHICLE_TELEMETRY.md` but was missing from the OpenAPI contract; this PR documents it there (HMAC provider callback + latest-position read) and extends the parity test (callback is HMAC-only, uniform 401, documented body fields all read by the ingest service, no vendor implied).
* Cost references / utilization report in the browser: stay unproxied. No M25 spec row (S01-S05 fields/actions, UX items) requires them, they need the separate `m25:cost` capability, and `ops_proxy_extension_slots.test.mjs` asserts they are not reachable through the BFF. They remain API-only for a backend/finance caller.
* Patient-safety linkage (isolation/infection flags, clinical needs): no contract from a clinical module exists for M25 to consume and none is invented. Trips carry no patient identifier; the handover guard requires external consent and receiving-facility proofs. Isolation/infection screening of a transfer therefore remains a human/clinical step outside this module (flagged in section (e)).

## (b) Tests and results

Environment: Windows, JDK 25.0.5+8, Maven 3.9.16, PostgreSQL 18.6 (container `m26-pg`), own database `w11_m25` (all V0*.sql migrations applied in CI order), runtime role `medicuria_operations_runtime` (LOGIN NOSUPERUSER NOBYPASSRLS, non-owner, FORCE RLS on every `medicuria_operations` table), env vars as in `.github/workflows/five-operational-integrations-ci.yml`.

| Command | Result |
|---|---|
| `mvn -o -Dtest='Transport*PgTest' test` (before the new class) | TransportExceptionPgTest 5, TransportHandoverPgTest 4, TransportPgTest 4, TransportTrackingPgTest 5 = 18/18 pass, 0 skipped |
| `TransportPgTest` repeated 20 times (clock-flake check) | 20/20 runs pass (4/4 each), 0 skipped. The fix holds: event times derive from the DB-stored `assigned_at`, not the JVM clock |
| `TransportLifecyclePgTest` (new, 6 tests) repeated 10 times | 10/10 runs pass (6/6 each), 0 skipped |
| `mvn -o test` whole operations-core suite, then `tools/assert_surefire_ran.py` with `tools/pg_required/operations-core.txt` | 206 tests, 0 failures, 0 errors, 0 skipped; all 21 named PG classes executed |
| `python -m pytest tests/test_m25_transport_openapi_parity.py tests/test_operations_controller_openapi_parity.py tests/test_operations_openapi_parity.py tests/test_operations_record_dto_parity.py tests/test_pg_skip_inventory.py` | 20 passed, 100 subtests passed (4 parity files); `tests/test_mega600_registers.py` 11 passed; `verify_module_acceptance.py`, `refresh_acceptance_status.py --check`, `check_acceptance_pr_updates.py origin/main` all pass |
| `node --test tests/m25_dispatch_board_frontend.test.mjs tests/ops_proxy_extension_slots.test.mjs tests/identity_restricted_transport.test.mjs` | 12/12 pass |

New in this PR: `TransportLifecyclePgTest` - full lifecycle to COMPLETED and vehicle reuse; illegal transitions from every state; per-transition wrong-role (`capability_denied`) and stale version; foreign facility and foreign cell get `not_found` and cannot move a trip; two simultaneous DISPATCH of the same version produce one winner; two trips racing for one vehicle leave one active assignment (V004 partial unique index). Added to `tools/pg_required/operations-core.txt` so a silent skip fails CI.

## (c) PR link and source SHA
In the PR body (branch `w11/m25-issue338`, base `97632500`).

## (d) Dependencies
Verified OIDC/JWT identity and `workforce_grants` writer (platform P03; M24 `ShiftAuthorityFeed` is consumed as a narrowing contract only); external consent and receiving-facility proof issuers (write `transport_transfer_proofs`; no staff API issues them); provider HMAC callback keys (`callback-keys`, shared with M37); M21-M23 and M37 are independent.

## (e) Blocked vs unblocked, and flags

### SAFE TO ENABLE IN SYNTHETIC-DATA TESTING ONLY
Needs the operations-core service with the restricted runtime role, OIDC test issuer, synthetic `workforce_grants` rows (permissions per `m25:*`) and the ops BFF (`/api/operations/proxy`):
* Vehicle registration and qualification (needs synthetic `vehicle_driver_qualified` evidence rows, as the tests insert them).
* Request, ASSIGN, DISPATCH (driver on a synthetic roster grant), ARRIVE, HANDOVER, COMPLETE, CANCEL; NON_PATIENT trips need no transfer proofs.
* PATIENT trips only if synthetic rows are inserted into `transport_transfer_proofs` by the database owner (simulating the external consent / acceptance systems); do not describe this as consent capture.
* Driver dispatch response, trip event log, exception raise / independent resolve / list, ESCALATE and RESUME, post-dispatch CANCEL approval; board and timeline reads (S01, S03, S04, S05 panels).
* Vehicle positions via the HMAC callback with synthetic keys; board shows CURRENT/STALE/NO_FIX.
* Cost references and utilization: API only (not in the browser by design), with `m25:cost`.

### DISABLED / NOT ENABLEABLE
* Live GPS/telematics vendor pull: no vendor, contract, sandbox or credentials (`gps_provider_not_configured`).
* Real patient transfers: consent and receiving-facility acceptance issuers do not exist; no patient identifiers or clinical needs are carried (missing external input; Issue #71 clinical review not claimed).
* Isolation/infection or other patient-safety flags: no consuming contract from clinical modules; remains a manual clinical step.
* Route/ETA planning, multi-member crew model, geofencing: not specified with data sources; not built.
* Roster-derived grants: the writer of `workforce_grants` is platform P03 (missing production wiring).
* French text on the M25 board/action panels: owned by PR #332.

## (g) What the independent reviewer must verify
1. Run the Transport*PgTest classes against a fresh PostgreSQL 18.6 as a NOBYPASSRLS non-owner role and confirm zero skipped.
2. Confirm ESCALATE-from-DISPATCHED-only is the intended product rule (or authorize widening).
3. Review the telemetry contract entry against `TransportTrackingApi` (HMAC-only, uniform 401) and confirm no vendor is implied.
4. Confirm cost/utilization should remain API-only.
5. Independently verify handover proof semantics with clinical operations, and that excluding patient identifiers is acceptable.
6. Attach evidence entries (requirementId, commitSha, command, result, artifactUrl, reviewer, environment) before any register status moves from `unverified`.

## Facility settings (3 December 2026)

Values that a hospital chooses are now settings of the facility, edited in M25-S01 under Hospital settings (operations-core V200). Reading uses `GET /api/v1/operations/M25/facility-settings`; changing uses `POST /api/v1/operations/M25/facility-settings/{key}` and needs `m25:configure`, the current version and a reason. No saved value means the default below, which is the value that was fixed in code. The next request uses a change. The previous value, reason and person are kept in a permanent history in the same transaction.

- `position_stale_minutes`: 15 (1 to 1440). Basis: Value fixed before on the dispatch board.
- `position_max_age_minutes`: 1440 (5 to 1440). Basis: 24 hours fixed before (MAX_AGE); it is also the ceiling, so a hospital can only tighten it.
- `exception_kinds`: DELAY, VEHICLE_ISSUE, CANCELLATION_REQUEST, ESCALATION, OTHER (must keep DELAY, CANCELLATION_REQUEST, ESCALATION). Basis: Value fixed in code before this change; unchanged until an administrator saves another one.

The operations audit and outbox tables need a work item, so the setting history table is the audit record, as for the M21 policy and the M37 settings.

Evidence: PostgreSQL 18.6 with the restricted runtime logins, full service test runs with 0 failures and 0 skipped: operations-core 465, reliability-core 31, offline-sync-core 44, integration-management-core 49. Web type check clean; tests/facility_settings_web.test.mjs 8 of 8. Author-run, synthetic data, not independently reviewed. Rendered browser check not run. New French text is unreviewed. Full inventory: docs/program/handoffs/audit-2026-12-02/HARDCODED_VALUES.md.
