# M26 Issue #338 gap-and-evidence: catering and dietary orders, services/nutrition-core (worker 2, second module)

Base: origin/main `976325009555ca6c219f61a9bc0a1b5d76a06b80`. Engineering evidence only. No production, clinical, security, legal or hospital acceptance is claimed; every module-acceptance status stays `unverified`. No VPS was accessed and no real patient data was used; every fixture is synthetic. This document extends, and does not replace, `M26_GAP_TABLE_2026-11-08.md` (round 2 table of 18 behaviours, already merged).

## (c) PR and source SHA
PR and head SHA: recorded in the PR body (branch `w2/m26-issue338`). Shared-file edits: none (no proxy slot, `page.tsx`, workflow or register-outside-M26 edit). Migrations: none added (nutrition-core V001-V002 unchanged), so no collision scan is needed.

## Headline findings
1. **Recovered, not rebuilt.** Orders, trays, delivery, safety gates, feed-time holds (#255), print data models and the expiry sweep (#276), and required meal-window / allergy-freshness configuration (#306) are already on main. This PR adds only: a database-free test proving the service REFUSES TO START without that configuration (`RequiredConfigStartupTest`, 8 tests), one CSS line fixing a mid-word wrap of the language label at 320 px, this document and the acceptance note.
2. **EN/FR is present and was rendered.** The earlier "English only" probe finding was wrong: 315 EN keys / 315 FR keys, same set (`dictionaries` read directly, plus `tests/m26_nutrition_frontend.test.mjs`). In a real browser (Next dev server on a worktree built from this head, Chromium pane) `/workforce/nutrition` and all four screens rendered French after choosing Francais in the language selector (`localStorage synq_lang=fr`, `<html lang=fr>`). The screens were in their fail-closed state ("the dietary service is not configured for this environment") because no cell/BFF was configured: that is expected and honest, but it means NO connected browser flow was run (see section e).
3. **Browser observations (not fixed unless stated).** (a) Fixed: at 320 px the language label wrapped mid-word ("Lang / ue"); `.langBox label{white-space:nowrap}` fixes it, re-measured one line, no horizontal overflow. (b) Not fixed: the document `<title>` of the four screens comes from the canonical register and stays English in French ("M26-S01 - Dietary patient worklist"). (c) Not fixed: on S03 with an empty ward code the disabled "Create draft plan" button shows the generic reason "The request was not understood." (the generic `err.malformed_request` key) instead of a field-specific hint. (d) The routes `/workforce/nutrition/worklist|orders|production|delivery` redirect to the canonical `/workforce/clinical/M26-S01..S04` (no duplicate routes). (e) The page text is English for a moment and switches after hydration (language is detected client-side from storage / navigator).
4. **A production `next build` of main fails for an unrelated reason** (`apps/web/app/workforce/privacy/privacy.module.css:58`: a CSS-modules "not pure" selector `.nav,...,:global(form)` inside `@media print`). Not M26, not touched; the rendered check used `next dev`, which compiles only the routes requested.
5. **Safety delta confirmed, contract change proposed (section f2).** `AllergyFeed` can carry a list or an empty list (verified none) but has no "withdrawn / unknown" message. If the clinical authority moves a patient from a listed state to UNKNOWN, M26 keeps the last snapshot until the configured freshness limit lapses. The window is bounded by `MEDICURIA_NUTRITION_ALLERGY_MAX_AGE_HOURS` (1-72 h) and every gate still fails closed once it lapses, but the interval is real.
6. **No in-process scheduler and no wired outbox relay.** The expiry sweep (`POST /orders/expiry-sweep`, `m26:order_expire`) must be called by an operations identity; `NutritionOutboxDispatcher` is a library class with no Spring wiring or sink, so outbox events accumulate (correctly fenced) until a deployer supplies a relay.

## (a) Requirement -> source -> test -> status
Spec file: `registers/acceptance/specifications/M26.json`, 21 requirements. Status key: verified (demonstrated by real tests at the layers that exist), partial (real code and tests cover part), blocked (cannot be demonstrated without something not built or not authorised).

**Denominator: verified 1 / partial 19 / blocked 1 / total 21.** Almost everything is partial because no screen has been exercised against a live backend and no clinical, native-speaker or assistive-technology review exists.

| Requirement | Source paths | Test paths | Status and remaining work |
| --- | --- | --- | --- |
| M26-SPEC-LIFECYCLE | `OrderService`, `ProductionService`, `DeliveryService`, `domain/Domain.java`, `Safety.java`, `db/migration/V001` | `NutritionPgIntegrationTest.fullLifecyclePrescribedCheckedPreparedDeliveredAcknowledged`, `prescriberCannotApproveOwnOrder...`, `allergyAddedAfterApproval...`, `DomainRulesTest` | verified (engineering): prescribed, checked (independent approval + fresh allergy reconciliation), prepared, delivered, acknowledged, with restriction/allergy reconciliation at every gate, on PostgreSQL 18.6 as the restricted role. The clinical rules themselves are not clinically reviewed |
| M26-UX-PERSONAS | `Domain.Perm` (`m26:*` grants), kitchen roles hold no clinical permission | `DomainRulesTest.kitchenRolesNeverHoldClinicalPermissions`, `NutritionPgIntegrationTest.kitchenStaffCannotCreateOrChange...`, `NutritionJwtHttpIntegrationTest.aValidSignedTokenReachesTheServiceAndEachPermissionIsEnforced` | partial: persona = permission set; the mapping of dietitian / kitchen coordinator / ward staff to grants is a hospital identity decision, no production roster |
| M26-UX-WORKFLOW | `OrderService.reviewOpenMeals` (feed time), `holdMeals`, worklist | `bedMoveDischargeAndNewFastingAreReviewedAtFeedTimeNotAtTheDoor`, `dischargeHoldsUndeliveredMeals...`, `allergyAddedAfterPlanningHoldsOnlyAffectedUndeliveredMeals`, `activeFastingExcludesPatient...` | partial: bed moves, discharge, fasting and allergy changes trigger review at feed time (API/DB level). Feeds are pushed by the clinical source (pull inbox gated); no connected screen run |
| M26-S01-FIELDS | `WorklistService`, `apps/web/components/nutrition/Worklist.tsx`, `lib/nutrition/client.ts` | `NutritionPgIntegrationTest.worklistFiltersSortsPagesAndFlagsExceptions`, `tests/m26_nutrition_frontend.test.mjs`; browser: fail-closed render EN/FR | partial: patient, location, diet, restrictions, fasting, last update returned and filtered by the API; screen rendered unconfigured only |
| M26-S01-ACTION | `Worklist.tsx` (open order), `GET /worklist/{patient}` | same | partial: no connected click-through |
| M26-S02-FIELDS | `OrderService`, `Orders.tsx`, `V001 diet_orders` CHECKs | `conflictingDietInstructionsAreRejectedByDomainAndByDatabase`, `amendmentSupersedes...`, frontend test | partial: diet, restrictions, texture, effective times, prescriber persisted; form rendered unconfigured only |
| M26-S02-ACTION | `POST /orders`, prescribe permission is clinical-only | `kitchenStaffCannotCreateOrChange...`, JWT test | partial: submission is clinical-source only by design; no connected screen run |
| M26-S03-FIELDS | `ProductionService`, `Production.tsx` | `cutoffIsEnforced`, `releaseHoldsLinesWhoseDietChangedSincePlanning`, `dispatchApprovalMustBeIndependent...` | partial: meal, ward, portions per diet/texture, restrictions, reviewed cutoff in the API; screen rendered unconfigured only |
| M26-S03-ACTION | `POST /batches/{id}/release` | `releaseHolds...`, `cutoffIsEnforced` | partial: no connected click-through |
| M26-S04-FIELDS | `DeliveryService`, `Delivery.tsx` | `mistakenPatientIdentityIsRejectedAndEscalated`, `invalidHandoversAreRefused`, `incidentsEscalateAndResolve...` | partial: patient identification, tray, current restrictions, time, exception in the API; screen rendered unconfigured only |
| M26-S04-ACTION | `POST /trays/{id}/deliver|acknowledge|return|exceptions` | same | partial: no connected click-through |
| M26-UX01 Scope | `registers/canonical-screens.json` S01-S04, redirect of `/workforce/nutrition/*` to `/workforce/clinical/M26-S0x` | frontend test, browser redirect check | partial: IDs and routes present; transitions/dialogs only statically tested |
| M26-UX02 Contracts | `contracts/openapi/medicuria-m26-nutrition-v1.yaml` | `tests/test_m26_openapi_contract.py` (parity with the Spring routes) | partial: parity proven; field dictionary, permission matrix and code systems are the reviewer's |
| M26-UX03 Visual | `nutrition.module.css` | browser check at 320 px, language-label fix | partial: no screenshot set at registered sizes, no visual review |
| M26-UX04 Responsive | same | browser: 320 px, no horizontal overflow on S03/S04 (`scrollWidth` 320) | partial: tablet, landscape, zoom and virtual keyboard not run |
| M26-UX05 Accessibility | `ui.tsx`, tablist fix from the WCAG PR | `docs/certification/WCAG_AUDIT_2026-11-08.md` (automated axe + keyboard, on main) | partial: no assistive-technology testing; not re-run here |
| M26-UX06 Localization | `lib/nutrition/i18n.ts` (315/315) | `m26_nutrition_frontend.test.mjs` (key parity, placeholders, no empty FR), browser FR render of S01-S04 and hub | partial: no native-speaker review; document titles stay English (finding 3b); no long-label/number/date test beyond `fmtTime` |
| M26-UX07 Workflow | `Db.command` (idempotency, versions), amend/cancel/revoke | `idempotentReplayAndKeyReuseWithDifferentPayload`, `concurrentApprovalsAreSerialisedByOptimisticVersion`, `revokeRacingTheDeliveryGate...`, `feedRejectsStaleAndUnknownPatients` | partial: normal, cancel, correct, denied, stale and retry demonstrated at API level; timeout/offline UI paths not browser-tested |
| M26-UX08 Security | `Db.scoped`, `Platform.actorFrom`, `proxy-policy.ts`, BFF route | `crossHospitalAndCrossFacilityAccessIsImpossible`, `runtimeRoleIsLeastPrivilegedAndRlsIsForcedEverywhere`, `scopeCannotBeWidenedByClaimsHeadersOrBodyFields`, `forgedExpiredAndMisbehavingTokensNeverReachTheService`, `RequiredConfigStartupTest.theRuntimeRoleCannotBeConfiguredToAPrivilegedPrincipal`, frontend test (print/sweep not exposed to the browser) | partial: cross-cell/facility, wrong-role, forged scope, replay, wrong-patient covered on PostgreSQL; telemetry redaction and export control not reviewed |
| M26-UX09 Clinical safety | all safety gates | engineering tests only | blocked: requires a qualified clinical review (identity, allergen reconciliation, substitution, handover); none exists and none is claimed |
| M26-UX10 Operations | service, outbox, V002 | `NutritionOutboxDispatcherPgIntegrationTest`, full suite | partial: real API on real PostgreSQL; no performance under representative data, outage or restore exercise; outbox relay not wired (finding 6) |

## (b) Tests run (this machine, 2026-11-08)
Environment: Windows 10, JDK 25.0.5+8 (Temurin), Maven 3.9.16, Spring Boot 4.1.2, disposable PostgreSQL 18.6 (`postgres:18.6` container, database `w2_m26_338`, dropped afterwards), runtime role `medicuria_nutrition_runtime` LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS non-owner, FORCE RLS (created by the test itself as in CI), Node 26.
Commit: base `976325009555ca6c219f61a9bc0a1b5d76a06b80` plus the working-tree changes of this PR.

| Command | Result |
| --- | --- |
| `cd services/nutrition-core && MEDICURIA_NUTRITION_PG_TEST=1 MEDICURIA_NUTRITION_TEST_JDBC_URL=jdbc:postgresql://127.0.0.1:15432/w2_m26_338 MEDICURIA_NUTRITION_TEST_ADMIN_USER=postgres MEDICURIA_NUTRITION_TEST_ADMIN_PASSWORD=<local> mvn -B -ntp verify` | BUILD SUCCESS: 67 run, 0 failures, 0 errors, 0 skipped (ApiAdmissionTest 4, DomainRulesTest 13, NutritionJwtHttpIntegrationTest 4, NutritionOutboxDispatcherPgIntegrationTest 3, NutritionPgIntegrationTest 35, RequiredConfigStartupTest 8). Baseline before this PR: 59 run |
| `python tools/assert_surefire_ran.py services/nutrition-core/target/surefire-reports --required tools/pg_required/nutrition-core.txt --allow tools/pg_skip_allowlist.txt` | "all 3 named classes executed with no unexplained skips" |
| `node --test tests/m26_nutrition_frontend.test.mjs tests/m26_print_binding.test.mjs` | 13 pass, 0 fail |
| `python -m pytest -q tests/test_m26_openapi_contract.py tests/test_pg_skip_inventory.py` | 5 passed |
| `python tools/verify_module_acceptance.py`; `python tools/refresh_acceptance_status.py --check`; `python tools/check_acceptance_pr_updates.py origin/main`; `python tools/audit_postgres_migrations.py` (static only) | all passed (see PR for the final run after the register edit) |
| Browser: `next dev` (port 3326) from this worktree, Chromium pane | EN hub and FR hub + S01-S04 rendered, 320 px overflow check; evidence is the observation list in finding 2/3 (no stored screenshot artifact) |

`tools/pg_required/nutrition-core.txt` already lists all three PostgreSQL classes (`NutritionPgIntegrationTest`, `NutritionJwtHttpIntegrationTest`, `NutritionOutboxDispatcherPgIntegrationTest`); `tests/test_pg_skip_inventory.py` passes, so a skipped class fails CI. The new `RequiredConfigStartupTest` needs no database and is not in that list on purpose.

Concurrency / cross-facility / wrong-role coverage that ran against PostgreSQL 18.6: `concurrentDuplicateRequestsYieldExactlyOneWinner`, `concurrentApprovalsAreSerialisedByOptimisticVersion`, `revokeRacingTheDeliveryGateNeverShipsRevokedDiet`, `concurrentSweepsExpireEachOrderExactlyOnce`, `sweepRacingRevokeProducesExactlyOneTerminalTransition`, `crossHospitalAndCrossFacilityAccessIsImpossible`, `kitchenStaffCannotCreateOrChangeClinicalPrescriptions`, `prescriberCannotApproveOwnOrder...`, and the signed-JWT HTTP tests for each permission.

## (d) Dependencies
* Clinical sources push through `PUT /feed/patients/{p}/context`, `/feed/patients/{p}/allergies`, `/feed/fasting/{i}` with permission `m26:clinical_feed` (integration principal). Real producers are M01 (identity/ward), M07 (allergies, PR #340 projection, gated) and the fasting source; none is connected.
* An OIDC issuer and audience (JWT with `medicuria_cell`, `medicuria_facility`, `medicuria_permissions`, `medicuria_grant_expires` claims) and an operations identity to call the expiry sweep.
* The browser BFF reuses the operations hospital sign-in session (`MEDICURIA_OPS_*`) and needs `MEDICURIA_NUTRITION_API_ORIGIN` (https only).
* An outbox relay sink (broker / M37 / HTTP), supplied by the deployment.

## (e) Blocked versus unblocked workflows
Unblocked at API + database level (synthetic): the whole lifecycle, amend/revoke/cancel, feed-time review holds, production plan, dispatch, delivery, acknowledgement, return, incidents, worklist, print data models, expiry sweep.
Not demonstrated: any connected browser flow (no backend is wired to the BFF), clinical event pull inbox (gated modules), printable issuance (templates stay `BLANK_SPECIMEN_UNAPPROVED`, models `SAMPLE_ONLY`, `issuable=false`), outbox relay.

## (f) SAFE TO ENABLE IN SYNTHETIC-DATA TESTING ONLY
Only in a non-production environment with synthetic patients and never on the Opesware VPS without the owner's separate instruction.

Service (`services/nutrition-core`, port `MEDICURIA_NUTRITION_PORT`, default 8095), all required:

| Variable | Value for synthetic testing | Note |
| --- | --- | --- |
| `MEDICURIA_NUTRITION_JDBC_URL` | `jdbc:postgresql://<host>:5432/<synthetic db>` | PostgreSQL 18.6; apply `db/migration/V001`, `V002` as the owner first |
| `MEDICURIA_NUTRITION_DB_USERNAME` | `medicuria_nutrition_runtime` | LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS, non-owner; the service verifies this on every transaction |
| `MEDICURIA_NUTRITION_DB_PASSWORD` | synthetic secret | never reuse a real secret |
| `MEDICURIA_NUTRITION_DB_RUNTIME_ROLE` | `medicuria_nutrition_runtime` (default; any other value refuses to start) | |
| `MEDICURIA_NUTRITION_OIDC_ISSUER`, `MEDICURIA_NUTRITION_OIDC_AUDIENCE` | the synthetic issuer / audience | |
| `MEDICURIA_NUTRITION_MEAL_WINDOW_MINUTES` | `120` | **TEST-ONLY synthetic value. Not a default, not a recommendation, not clinically approved.** Required: the service refuses to start without it (proved by `RequiredConfigStartupTest`). Sanity bounds 15-720 only |
| `MEDICURIA_NUTRITION_ALLERGY_MAX_AGE_HOURS` | `24` | **TEST-ONLY synthetic value. Not a default, not a recommendation, not clinically approved.** Required, same proof. Sanity bounds 1-72 only |
| `MEDICURIA_NUTRITION_FACILITY_ZONE` | fallback only, **no default** | M02 gives the zone when `MEDICURIA_NUTRITION_SCHEDULING_*` is set; without either, work that needs the zone stops with `facility_time_zone_unavailable` |

The hospital must choose the real window and freshness limit; these two numbers are the values the tests use (`NutritionJwtHttpIntegrationTest` uses 24 and 120 as well).

Browser: `MEDICURIA_NUTRITION_API_ORIGIN=https://<nutrition service origin>` plus the existing `MEDICURIA_OPS_OIDC_ISSUER`, `MEDICURIA_OPS_OIDC_CLIENT_ID`, `MEDICURIA_OPS_OIDC_CLIENT_SECRET`, `MEDICURIA_OPS_WEB_ORIGIN`, `MEDICURIA_OPS_API_ORIGIN`. Without them the screens stay fail-closed (verified).

Flows that may run in synthetic testing today, API-first (service started with the table above, synthetic JWTs carrying the `m26:*` grants the flow needs):

1. Feed synthetic patient context, allergies and fasting, as `m26:clinical_feed`.
2. Prescribe (`m26:order_prescribe`), independent approval (`m26:order_approve`, fresh allergy snapshot required), amend, cancel, revoke.
3. Production plan: plan, release, prepared, independent dispatch approval, substitution proposal and clinical decision.
4. Delivery: tray dispatch, identity-confirmed delivery, acknowledgement, return, exceptions, incidents.
5. Worklist (`m26:worklist_read`) with exception flags.
6. Expiry sweep (`m26:order_expire`) called from an operations identity, and print data models (`GET /print/orders/{id}`, `GET /print/trays/{id}`): SAMPLE_ONLY data, never issuable.
7. The four screens in a browser only after a trusted backend and the BFF variables exist; today only the fail-closed state is verified.

## (f2) Proposed additive contract change: AllergyFeed withdraw / unknown (NOT implemented; M07 is not changed here)
Problem: `AllergyFeed` (`allergenCodes`, `sourceVersion`, `verifiedAt`) cannot say "this patient's allergy status is now unknown or the previous statement was withdrawn". M07 (PR #340) documents the same delta: a transition to UNKNOWN produces no feed, and M26 only notices through its own freshness check (`ALLERGY_OUTDATED`).

Proposal (additive, backward compatible, `medicuria-m26-nutrition-v1.yaml` minor revision):
* Add optional `state` to `AllergyFeed`: enum `LISTED` | `NO_KNOWN` | `UNKNOWN` | `WITHDRAWN`. If absent: derived exactly as today (empty list = `NO_KNOWN`, non-empty = `LISTED`), so every existing producer keeps working.
* `UNKNOWN` and `WITHDRAWN` require `allergenCodes: []`, carry a normal `sourceEventId`, monotonic `sourceVersion` and `verifiedAt`, and are consumed once per event like any feed.
* M26 behaviour on `UNKNOWN` / `WITHDRAWN`: replace the snapshot with a blocking one (`no_known_allergies=false`, explicit state column via a new additive migration), so `Safety`/`Domain.evaluate` treat the patient as UNKNOWN immediately (existing `ALLERGY_MISSING` semantics), hold undelivered meals through the existing `reviewOpenMeals`, audit and outbox as for other feeds. Never infer "no known allergies" from an empty list that arrived with a non-`NO_KNOWN` state.
* Needs before implementation: M07 (owner of the allergy authority) agrees the vocabulary; a migration number after re-scanning main and open PRs; tests for stale/monotonic versions, replay, UNKNOWN-to-LISTED recovery and the review hold. This PR does not change M07 or the contract.

## DISABLED / NOT ENABLEABLE
| Flow | Reason |
| --- | --- |
| Clinical pull inbox (M26 pulling events from clinical modules) | Issue #71: the producing clinical modules (M07-M13) are gated; M26 only consumes pushed feeds |
| AllergyFeed withdraw / UNKNOWN message | contract change proposed above, needs M07 agreement; not implemented |
| Printable issuance (HT-REH-001 diet order, HT-REH-002 tray verification) | templates `BLANK_SPECIMEN_UNAPPROVED`, models `SAMPLE_ONLY`, `issuable=false`; legal and clinical template approval missing |
| Outbox relay to a broker / notifications | no sink wired in the service; deployer must supply one |
| Scheduled expiry | no in-process scheduler; an operations identity must call the sweep |
| Connected browser flows | no trusted backend/BFF origin, no roster, no provider sign-in in this environment; only the fail-closed state is verified |
| Any production, clinical-release or real-patient use | no clinical approval of diets, allergen rules, windows or thresholds; Issue #71 and hospital governance |

## (g) What the independent reviewer must verify
1. That `RequiredConfigStartupTest` exercises the shipped `application.yml` (no `:default`) and that out-of-range and blank values refuse to start; that 120 minutes and 24 hours are used only in tests and in this document as TEST-ONLY.
2. Run the Java suite against a fresh PostgreSQL 18.6 as a non-owner NOBYPASSRLS role and confirm no class is skipped.
3. Clinical review of diet/texture/allergen reconciliation, substitution decisions, independent approval, the feed-time hold rules and the fail-closed behaviour on stale/unknown allergy data; decide the real meal window and allergy freshness limit.
4. Review the proposed AllergyFeed `state` change together with the M07 owner.
5. A connected browser run (trusted backend, BFF env, real roster) with screenshots at registered sizes, assistive-technology testing and native-speaker French review, including the English document titles and the generic disabled reason on S03.
6. Printable template legal/clinical approval before any issuance.
7. Operations: relay sink, sweep scheduler, backup/restore, performance with representative data.

## M07 to M26 delivery worker (decision 16, 3 December 2026)

* The worker gets its M26 writer token from the issuer with client credentials, at most 900 seconds, and renews it 60 seconds before the end (RFC 6749 section 4.4). A longer token is refused.
* Claim and result are separate short transactions. No database lock is held during a remote call. One crash or lost answer leads to a repeat that M26 recognises.
* V186 adds the patient key to `m07_nutrition_delivery.receipts`.
* The synthetic stack definition starts the worker. The images with this code were not run live.
* The hospital still commissions the consent policy and terminology.

## Hospital settings and time zone (3 December 2026)

`meal_cutoff_hours` (default 4, 1 to 24) is a hospital setting in M26-S03: V006, read `m26:worklist_read`, change `m26:plan_release`. The facility time zone is read live from M02 before the transaction. The deployment value is only the fallback. Without a zone, work that needs it stops with `facility_time_zone_unavailable`; UTC is never assumed.

Evidence: Tests of 3 December 2026 on PostgreSQL 18.6: nutrition-core 77, analytics-core 46, hr-payroll-core 60, clinical-content-core 36, cell-lifecycle-core 88, operations-core 470, all passed; web type check passed; 185 of 187 web test files passed (identity_pg_tls_runtime needs a TLS database, m05_note_rendering_security fails on Windows path separators). Author-run, synthetic data, not independently reviewed. Rendered browser check and Helm render not run. New French text is unreviewed.
