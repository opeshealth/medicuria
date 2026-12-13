# Corrections audit of merged work (M01-M06, M21-M27), 2026-11-08

Auditor: audit worker (Claude Sonnet 5.5). Scope: modules owned by the original Claude (M01-M06, M21-M27) and PRs merged up to main 3cce8b8f06071d246d0303ed03a8f1f286ae8490. Modules M14-M20 and M28-M40 are reported only, never edited.
This is engineering evidence. It is not clinical, security or operational acceptance, and it changes no acceptance status (all remain unverified).

Severity: H = a check that should have caught a defect did not run or was false; M = silent weakness or latent defect; L = hygiene.
Fix column: PR numbers refer to exerateanalytical/medicuria; "open" always carries the reason.

## A. Tests weakened, skipped, not collected, not wired

| # | Finding | Evidence | Sev | Fix |
|---|---|---|---|---|
| A1 | `NutritionPgIntegrationTest.allergyAddedAfterApprovalBlocksUntilClinicallyReconciled` and `fastingStartedAfterDispatchApprovalBlocksTrayLoad` were edited (commit 63ec766a) to reset the meal to DISPATCHED with admin SQL after the feed-time review (also added in that commit) holds it. Audited: the load gate IS still genuinely covered. After the reset, `delivery.load` must return 409 with `ALLERGY_CHANGED` + `ALLERGEN_CONFLICT` (or `FASTING_ACTIVE`), and the allergen incident row (ALLERGEN_RISK / CRITICAL) is asserted. The feed-time hold is asserted separately (`HELD` before the reset; `allergyAddedAfterPlanningHoldsOnlyAffectedUndeliveredMeals`, `bedMoveDischargeAndNewFastingAreReviewedAtFeedTimeNotAtTheDoor`). The reset simulates a missed review by the owner role; there is no production path to that state, so no further test can reach the gate without the SQL step. Full class re-run on PostgreSQL 18.6: 35 tests, 0 failures, 0 skipped. | `services/nutrition-core/src/test/java/org/medicuria/nutrition/NutritionPgIntegrationTest.java` | L | no code change needed (documented) |
| A2 | `PatientLookupIndexPgIntegrationTest` self-skips through `Assumptions.assumeTrue` when `MEDICURIA_CC_TEST_INDEXER_USER` is absent. The M04/M05/M06 lanes run all tests with only `MEDICURIA_CC_PG_TEST`, so there it is silently skipped; a lane that lost its env would stay green. Same pattern in ~20 clinical-core PG classes and the nutrition class. | `.github/workflows/m0{1,4,5,6}-*.yml` | M | #304: `tools/assert_surefire_ran.py` (unit-tested) fails the M01 lane if PatientLookupIndex/PatientIdentity/Registration/RegistryHttp PG classes skip, and the M26 lane for NutritionPgIntegrationTest. Follow-up (branch w/pg-skip-guard): guard applied to every lane that runs a self-skipping class of clinical-core, operations-core, scheduling-core, nutrition-core, referrals-core, hr-payroll-core (inventory `tools/pg_required/`, allow-list `tools/pg_skip_allowlist.txt`, inventory test `tests/test_pg_skip_inventory.py`); M04/M05/M06 lanes now provision `medicuria_lookup_indexer`. Only `PatientLookupIndexPgIntegrationTest` was skipping with the CI env set; the rest skip only if a lane loses its env flag. |
| A3 | `tests/test_m23_openapi_contract.py`, `test_m24_...`, `test_m26_...` only ran as `python file.py`; `pytest` collected 0 tests ("no tests ran"). | local `pytest -q` before/after | H | #298 (collected test function kept alongside script entry; workflows use pytest) |
| A4 | `tests/test_m22_stores_openapi_parity.py` was referenced by no workflow and FAILED on main: the M22 JSON contract lacked `POST .../movements/{movementId}/custody` and `GET .../reports/returns-review` (both live in `StockControlApi`). Hard-coded route count 11. | `contracts/openapi/medicuria-operations-m22-stores-v1.json` | H | #298 (contract completed, count 13, DTO/permission checks extended) |
| A5 | Parity/contract tests referenced by no workflow: `test_m21_procurement_openapi_parity.py`, `test_m21_procurement_ext_openapi_parity.py`, `test_m22_stores_openapi_parity.py`; node tests `m01_s01_s03_web`, `m01_identity_extensions_contract`, `m01_document_catalog`, `m05_note_commands_web`, `m02_scheduling_extensions_web`, `m22_stock_class_parity`, `m23_detail_screens`, `m25_dispatch_board_frontend`, `ops_proxy_extension_slots`. All 9 node files pass locally (38 tests). | script comparing `tests/` against `.github/workflows` | H | #298 (Python), #299 (node) |
| A6 | Other test files referenced by no workflow, not mine: 57 legacy `tests/test_v*.py` (pre-programme, e.g. `test_v300_appointment_*`, `test_v630_outbox.py`), `test_triage_*gate*.py`, `test_merge_ledger.py`, `test_preview_browser.py`, `m32_privacy_governance_web`, `m34_*`, `m38_queue_enrollment_web`, `tests/test_tsx_syntax.cjs`. Also ~85 `tests/test_*.py` scripts have no test function (pytest collects them as import-time asserts); of the contract ones `test_m28/m30/m38/m39/m40_openapi_contract.py` belong to the other Claude. | same script | M | open: legacy tests may be obsolete (needs owner triage); M28-M40 files reported to the other Claude, not edited |
| A7 | `tests/m38_device_client` path `tests/e2e/launch.mjs` referenced by `m38-device-client-ci.yml` does not exist; `m40-full-backup-chain-ci.yml` path filter names a missing runbook. | `tests/` listing | L | open: other Claude's modules (M38, M40) |

## B. Hardcoded clinical values, defaults, approvals; GENERAL_SUPPLIES

| # | Finding | Evidence | Sev | Fix |
|---|---|---|---|---|
| B1 | M26 fasting overlap used a built-in 2 hour meal window. | `services/nutrition-core/.../domain/Domain.java` (`Duration.ofHours(2)`) | M | #306: required configuration `medicuria.nutrition.meal-window-minutes`, carried in `SafetyInput`; domain test added; PG18.6 59/59 pass. No window is clinically approved. |
| B2 | M26 allergy freshness limit silently defaulted to 24h (`${...:24}` in `Db.java` and `application.yml`). | those files | M | #306 (default removed; service fails to start without configuration) |
| B3 | M22 `StockClassGuard` treats legacy items with no class as `GENERAL_SUPPLIES` ("default safe") and screens only the declared class fields and class-name tokens, never the item title or SKU. Tests register "gauze" and "surgical gloves" as `GENERAL_SUPPLIES`, which implies clinical consumables are general supplies. The label settles nothing: it is an input the registrant types, not a classification decision. The guard itself says it defines no pharmacy classification and the closed list is provisional pending reviewer decisions. | `.../domain/StockClassGuard.java` (`DEFAULT_CLASS`), `OperationsConnectorPgTest`, `OperationsIntegrationsPgTest` | M | open: renaming fixtures/changing the legacy default alters M22 behaviour and needs the M13 boundary decision (docs/M22_MEDICATION_BOUNDARY_GUARD.md) plus a PostgreSQL run; recommend neutral fixture names (stationery pad, linen sheet) and an explicit migration decision for unclassified legacy rows |
| B4 | Searched main code of M01-M06/M21-M27 for thresholds, rates, defaults, auto-approvals: no other built-in clinical value found. Payroll rates, rest hours and allergy limits come from configuration/data; workflow `APPROVED` strings are permission-gated transitions, not defaults. `InboxEscalationWindow` thresholds are caller-supplied with sanity bounds. Scheduling recurrence limits (92 days, 5-1440 minutes) are sanity bounds, not clinical rules. | grep of `services/*/src/main` | L | none needed |
| B5 | Operations table-count assertions in workflows are hard-coded (`test "$n" = 12` in m23, `= 22` in m27, `= 14` in operations-seven-pg16-rls). Adding a table breaks the lane or, worse, someone edits the number to make it pass. | `.github/workflows/m23-*.yml:63`, `m27-pg18-rls-integration.yml:50`, `operations-seven-pg16-rls.yml:37` | L | open: replace by comparing against "every table has FORCE RLS" (the round-2 brief already moved the ops check this way; these three still count) |

## C. Duplicate M02 implementation

| # | Finding | Evidence | Sev | Fix |
|---|---|---|---|---|
| C1 | clinical-core V012-V014 (`medicuria_appointment_*_quarantine`, 81 classes in `org.medicuria.scheduling`, mocked-JDBC tests) duplicates scheduling-core V001-V008. The slice has no grants, policies, overlay, endpoint or importer; the scheduling BFF targets scheduling-core. | decision record below | M | #303: decision record `M02_CLINICAL_CORE_QUARANTINE_DECISION_2026-11-08.md` + collected fence test + workflow. Deletion deliberately not done (applied migration history; needs owner consent); retirement steps listed in the record. |

## D. Workflows: dead refs, hard-coded counts, path filters

| # | Finding | Evidence | Sev | Fix |
|---|---|---|---|---|
| D1 | 13 workflows triggered `push` only on merged/abandoned `work/*` branches (M01-M04 web, M02 x2, M24, M26, M27 x3, operations-seven x5); the five operations-seven workflows had no `pull_request` trigger at all, so they never ran. The branches still exist on the remote, so a "missing ref" scan does not find them; the defect is that they are not main. | `.github/workflows/*.yml` | H | #299 (push main + PR path filters) |
| D2 | Reviving the dormant lanes exposed bit-rot that nobody had seen: the JDBC lane applied only V001-V004 (tests need `stock_lots`, `pm_safety_holds`, ...); the screens lane asserts text ("seven administrative modules") absent from the code; the next-build lane fails `npm install --package-lock-only` with E404. | CI logs of #299 runs 42468077008/-115/-105 | M | #299: JDBC lane now applies all `V0*.sql`; the other two are `workflow_dispatch`-only with the reason inline. Open: owner to repair the screens assertion and the npm graph. |
| D3 | M24 and M26 `pull_request` path filters omitted their own contract test, generator and screen/API paths, so edits there skipped the checks. | `m24-hr-ci.yml`, `m26-nutrition-ci.yml` | M | #299 |
| D4 | No workflow ran 4 of the node tests of M01/M05/M02 (A5). | | M | #299 |
| D5 | Hard-coded `-ge 20` source count in `m03-triage-java25-ci.yml:37`; table counts (B5). | | L | open (see B5) |
| D6 | `m01-registration-ci.yml` push trigger has no branch filter (every push of every branch); M03 lanes trigger on push to main only with path filters. Not wrong, noted. | | L | none |

## E. Placeholder controls

| # | Finding | Evidence | Sev | Fix |
|---|---|---|---|---|
| E1 | `EmergencyIntakeWorkbench` renders a permanently disabled "Open emergency encounter" button and a disabled "Immediate disposition" select. They are labelled, `aria-disabled`, tied to a visible explanation (the encounter command service is not integrated), and asserted by `tests/m03_emergency_intake_web.test.mjs`. This is the fail-closed pattern the brief asks for, not a faked connection, but it is still a control with no backend. | `apps/web/components/triage/EmergencyIntakeWorkbench.tsx:80,84` | L | open: remove both when the M04 encounter command service has production wiring (needs the integration lead's P03 work) |
| E2 | No other controls with empty handlers, `href="#"`, "coming soon" or TODO in the components of M01-M06/M21-M27 (grep). Analytics/content components contain disabled-with-reason `ActionButton`s (other Claude's modules, not reviewed). | grep | L | none |

## F. Inconsistent identifiers (listed, not decided)

| # | Finding | Evidence |
|---|---|---|
| F1 | Two schemes for document templates. `registers/hospital-document-template-catalog-v1.json` uses `DOC-Mnn-nn` (286 ids, e.g. `DOC-M12-01` imaging request). The printable catalogs `apps/web/app/ui/printables/catalog-*.json` use `HT-<GROUP>-nnn` (358 ids across 24 files, e.g. `HT-RAD-002` for the same imaging request). `data-bindings-m26.json` and the M12 dossiers use both (`DOC-M12-01 / HT-RAD-002`). No machine-readable mapping between the schemes exists. |
| F2 | The HT group prefix is not the module id (RAD=M12, REH, SPC, CON, SYS, NUR, ...), and `DOC-M13-*`/`DOC-M17-*` counts differ from `HT-*` counts, so a 1:1 correspondence cannot be assumed. |
| F3 | Screen ids `Mnn-Snn` (canonical-screens.json) versus requirement ids `Mnn-<NAME>` in `registers/acceptance/modules` versus checkpoint ids `Mnn-nn` in `registers/mega600`: three id spaces with no cross-reference file. |
| Decision needed from the coordinator: choose one canonical template id and generate the other as an alias table. |

## G. Migrations

| # | Finding | Evidence | Sev | Fix |
|---|---|---|---|---|
| G1 | Two operations-core migrations share version 30: `V030__m23_safety_holds.sql` (M23, reserved V030-V034) and `V030__m29_publication_effective_dating_immutability.sql` (M29, other Claude). CI applies by glob so the order is deterministic (m23 before m29), but any Flyway-style runner rejects duplicate versions. | `services/operations-core/db/migration/` | H | open: M29 belongs to the other Claude; the correct fix is to renumber the later-merged file (M29) to a free number in its own range, not to renumber applied M23 history. Reported. |
| G2 | operations-core numbers jump (V021 -> V025, V027 -> V030, V036 -> V040, V040 -> V060 -> V070): gaps only, matching reserved ranges (M22 V025-029, M23 V030-034, M25 V035-039, M27 V040-044) plus M29/M31 ranges; no overlap found other than G1. clinical-core: V027-V029 unused, V030/V035/V040/V045/V050 match the M01/M03/M04/M05/M06 reservations. | directory listings | L | none |
| G3 | `GRANT` / `CREATE POLICY` live inside migrations in operations-core (19 files), scheduling-core (V001, V004-V006), nutrition-core (V001) and hr-payroll-core, whereas clinical-core keeps them in `db/runtime-authority/R0xx` overlays. `tools/audit_postgres_migrations.py` covers clinical-core only and passes. clinical-core `db/migration` contains no GRANT/CREATE POLICY. | grep | M | open: these services have no overlay mechanism or CI step; moving statements would change every CI lane and the deployment recipe. Recommend extending the audit tool to every service and migrating when each service gets overlays. |
| G4 | No `R031-R034` / `R043-R044` overlay gaps are a defect (reserved, unused). `R037` overlay belongs to `V036`: naming offset, not a conflict. | | L | none |

## H. Register / acceptance claims versus evidence

| # | Finding | Evidence | Sev | Fix |
|---|---|---|---|---|
| H1 | All 40 `registers/acceptance/modules/*.json`: every requirement `unverified`, `engineeringAccepted`/`productionAuthorized`/`coverageComplete` false, no evidence attached. No claim exceeds evidence. | scripted scan | - | none |
| H2 | `registers/mega600/M01,M02,M04,M05,M06,M16.json`: every `verified_*` checkpoint has evidence paths that exist; every Python/node evidence test is now referenced by a workflow. 3-4 checkpoints per module (`-01`..`-03`, `-08`) are process checkpoints (record SHA, read ownership register) whose evidence is a document, not a test; statuses are labelled `verified_new` although nothing executable backs them. The summaries state "n of 30 verified; 30/30 is not claimed". | scripted scan | L | open: rename to a process status in a future register schema change (the validator `tests/test_mega600_registers.py` fixes the allowed statuses) |
| H3 | M03 has no `registers/mega600/M03.json` (module gap tables live under docs/program/mega600). | listing | L | open |
| H4 | `registers/mega600/M07-M15,M17-M20,M36.json` are the other Claude's. Observed only: 26 of 30 `blocked`. Not reviewed further. | | - | report only |

## I. Items for the other Claude (not touched)

* G1 (M29 `V030` duplicate), A6 (M28/M30/M38/M39/M40 contract scripts not collected), A7 (M38/M40 workflow refs), H4.

## J. PRs from this audit (all against main, none self-merged)

| PR | Concern |
|---|---|
| #298 | collected M23/M24/M26 contract tests, M22 contract drift, M21/M22 parity workflow |
| #299 | dormant workflow triggers, path filters, orphan node tests, JDBC lane migrations, two bit-rotted lanes made manual |
| #303 | M02 duplicate slice fence and decision record |
| #304 | silent-skip guard for M01/M26 PostgreSQL classes |
| #306 | M26 hard-coded meal window and allergy freshness default |
| (this PR) | this document |

## K. Method and limits

Compared `tests/` with `.github/workflows` by file name; parsed every workflow with PyYAML for trigger branches, path filters and referenced files; ran every M21-M27 contract/parity and the nine orphan node tests locally; grepped service sources for numeric clinical constants and defaults; read the 2026-11-08 history of the M26 tests; scanned registers programmatically. Not done: manual review of all ~600 clinical-core classes, of every printable template, or of other Claude's modules. A clean grep does not prove absence of a hard-coded value.
