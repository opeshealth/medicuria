# M07 allergies, intolerances and reconciliation: Issue #338 gap and evidence (2026-11-08)

**GATED BUILD, DARK, UNMERGED. Not authorized under Issue #71. Engineering evidence only: no clinical, security or operational acceptance is claimed, and nothing here says "ready".**
Base: `origin/main` `a75eabbcf0b798b634d789abb35bdb7ff20e7c40` (the exact PR head SHA is recorded in the PR, not guessed here). Worker: PLATFORM worker (shared `patient_safety_state` plus M07). Migrations V051-V053, overlays R051-R053.

## a. Requirement to source to test to status (spec ids from `registers/acceptance/specifications/M07.json`)
Denominators: 25 requirements; verified 0, partial 20, blocked 5. Nothing is "verified": the independent reviewer under Issue #71 has not attributed or signed off.

| Requirement | Source | Tests | Status |
|---|---|---|---|
| M07-SPEC-LIFECYCLE (unassessed to assessed, independent item status, no unknown-to-negative) | `V052`, `AllergyJdbc`, `AllergyFeedProjection`, `PatientSafetyState` snapshot | `AllergyPgIntegrationTest` (distinct states, feed), `PatientSafetyStatePgIntegrationTest` (snapshot), `AllergyContractTest` | partial |
| M07-UX-PERSONAS | capability strings `allergy:*` in `AllergyHttpHandler` | role tests in `AllergyHttpPgIntegrationTest` | partial: who holds which capability is a hospital decision, not supplied |
| M07-UX-WORKFLOW | `AllergyJdbc` (assess, record, prepare/decide) | `AllergyPgIntegrationTest` | partial |
| M07-S01..S05-FIELDS (5) | `AllergyWorkbench.tsx`, `AllergyModel`, `V052` | `m07_allergies_web.test.mjs`, `AllergyPgIntegrationTest` | partial each: no browser/visual run |
| M07-S01..S05-ACTION (5) | BFF verbs `summary`/`record`/`prepare`/`decide`/`correct` | `m07_allergies_web.test.mjs`, `AllergyHttpPgIntegrationTest` | partial each |
| M07-SAFETY-H02 (stale allergy/order guard) | `PatientSafetyState.lock/advance/lockAndRead` | R01 race, 100 paired submissions, lock budget in `PatientSafetyStatePgIntegrationTest`; stub dependent writer in `AllergyPgIntegrationTest` | partial: M08 does not exist, only the shared half is built |
| M07-ARCH-001 (named writers) | platform helper, V053 registration hook | hook and backfill tests | partial: M01 demographics, M06, M08, M09 writers do not call it yet |
| M07-UX01 scope | routes in `registers/screen-routes.json`, `page.tsx` hunk | route test in web test | partial |
| M07-UX02 contracts | `contracts/openapi/medicuria-m07-allergies-v1.json` | `tests/test_m07_allergy_contract.py` | partial: permission matrix and code systems are the reviewer's |
| M07-UX06 localization | `allergy-i18n.ts` | EN/FR key parity test | partial: no real long-label or accent/number/date tests |
| M07-UX07 workflow paths | stale, denied, replay, cancel, reject in PG tests | `AllergyPgIntegrationTest` | partial: no offline/timeout UI paths |
| M07-UX08 security | RLS, forged scope, IDOR, direct-SQL bypass tests | PG classes | partial: no redacted-telemetry/export/proxy-expiry evidence |
| M07-UX03 visual, UX04 responsive, UX05 accessibility | none run | none | blocked (no screenshots, 320px, axe or assistive-technology run) |
| M07-UX09 clinical safety, UX10 operations | none | none | blocked (qualified clinical review; real API, load, downtime) |

## b. Commands and real results (local; Windows; PostgreSQL 18.6 in container `m26-pg`, own database `w_m07`; roles `medicuria_clinical_runtime` NOBYPASSRLS non-owner)
- `mvn -B -ntp -o test` in `services/clinical-core` with the CI environment variables: **197 run, 0 failed, 0 skipped** (includes `PatientSafetyStatePgIntegrationTest` 13, `AllergyPgIntegrationTest` 14, `AllergyHttpPgIntegrationTest` 3, `AllergyContractTest` 5; also proves the V053 hook breaks no M01-M06 test and `PatientReferenceIntegrityPgIntegrationTest` still passes).
- `node --test tests/m07_allergies_web.test.mjs`: 10 pass. `python -m unittest tests.test_m07_allergy_contract tests.test_mega600_registers`: pass. `tools/verify_module_acceptance.py`, `verify_spec_extraction.py`, `verify_acceptance_crosswalk.py`, `refresh_acceptance_status.py --check`: pass. `tsc` on the new files: no errors in them (only an environment lack of `lucide-react` types in unrelated files).
- Pre-existing, not caused here: the whole-repo `node --test tests/` shows 19 failing files/tests (database-dependent web tests and `ui_all_specific_contracts`); `ui_all_specific_contracts.test.mjs` fails identically with this PR stashed.
- CI on the exact PR head: see the PR (lane `.github/workflows/m07-safety-state-ci.yml`); not asserted here.

## c. Dependencies
Platform: `patient_master_index` (M01), `clinical_outbox`/dispatcher. M26 consumes `AllergyFeed` (pull projection; deltas documented in `AllergyFeedProjection`: no withdraw/unknown message; item status flattened by governed policy). M08/M09/M13 consume the platform helper (not started, per coordinator).

## d. Blocked versus unblocked workflows
Unblocked (engineering): record, correct, explicit assess, maker-checker reconciliation, summary/history reads, M26 projection, platform lock/advance/snapshot. Blocked: anything needing clinical content or M08+ (order reassessment on allergy change, prescribing guard, high-risk alerts, emergency override, pharmacist review persona), production OIDC/DB wiring of the handler (integration lead), browser/visual/accessibility evidence.

## e. SAFE TO ENABLE IN SYNTHETIC-DATA TESTING ONLY
Only on a non-production environment with synthetic patients, never the VPS without the owner's instruction, and only with all of:
- `MEDICURIA_M07_ENABLED=true` and `MEDICURIA_M07_AUTHORIZATION_REF=<non-empty reference>` (also read by the BFF) and a trusted cell origin (`MEDICURIA_TRUSTED_CELL_ORIGIN`);
- migrations V051-V053 and overlays R051-R053 applied; `AllergyHttpHandler` mounted with bearer admission by the integration lead;
- synthetic governed configuration activated through the maker-checker path (`SafetyGovernedConfig.propose` then `approve` by a different actor): `SAFETY_INPUT_REGISTRY` (must list `m07.allergy_status` for module M07), `M07_TERMINOLOGY_BINDINGS` (use `urn:synthetic:*` systems), and for the feed `M07_FEED_POLICY` plus `M07_FEED_CODE_MAP`;
- flows: record, correct, assess, reconcile (two different synthetic users), summary/history, feed pull, EN/FR screens.
Every one of these is refused (`module_not_authorized`, `terminology_unconfigured`, `safety_registry_unconfigured`, `FEED_UNCONFIGURED`) when its flag or configuration is absent.

## f. DISABLED / NOT ENABLEABLE under Issue #71
- Any real-patient or production use (no independent attribution or written authorization; clinical content is not supplied: terminology bindings, registry, freshness rules, feed policy and code map, privilege assignment).
- Order reassessment on allergy change, prescribing/dispense guard use of the snapshot (M08/M09/M13 not built), emergency override, alerts.
- Connecting M26 live (needs the adapter that calls the feed endpoint and a clinical decision on item-level mapping and freshness).
- Backfill of existing patients in a real database (reviewed job).

## g. What the independent reviewer must verify
RLS and grants in R051-R053 (runtime role has no DELETE; column-limited UPDATE); the two DB-level maker-checker constraints; append-only triggers; the NKA-versus-live-entry deferred invariant; that an empty list is only ever produced from the explicit act; lock order and the 500 ms budget with at most two whole-transaction retries; the M01 hook is fail-soft; audit hash chain (per tenant, facility, patient); that no clinical vocabulary, default or threshold exists in code (contract test greps for it); the feed deltas for M26; and the open Issue #71 questions in `M07_SAFETY_STATE_CONTRACT_AND_TEST_PLAN_2026-11-08.md` section 4.
