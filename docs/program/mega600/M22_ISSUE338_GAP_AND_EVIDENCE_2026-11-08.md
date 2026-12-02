# M22 General stores and non-medication inventory: Issue #338 gap and evidence (2026-11-08)

Engineering evidence only, synthetic data only. No clinical, security, operational or production acceptance is claimed, and nothing here is "ready". Medication stock is M13's (Issue #71 gated) and is not touched.

* Started from origin/main `976325009555ca6c219f61a9bc0a1b5d76a06b80`. Source SHA of this change: see the PR (the head SHA is reported in the PR and in the worker report, not duplicated here to avoid a self-referential commit).
* Worker 8, module M22, branch `w8/m22-issue338`. Spec: `registers/acceptance/specifications/M22.json` (26 requirement ids).

## 1. What was recovered (not rebuilt)

| Area | Merged source | Evidence |
|---|---|---|
| Lot/bin balances, append-only ledger, RECEIVE/RESERVE/ISSUE/RELEASE/RETURN, trusted-evidence gates | V001, V003, `domain/StockLedger.java`, `OperationsStore.moveStock` | `StockLedgerTest` (4), `OperationsAuthorityPgIntegrationTest.actualM22LotBinStockMovesAreAtomicIdempotentAndNeverNegative` |
| Cycle count capture and independent review (never moves stock) | V011, `OperationsIntegrationService` | `OperationsIntegrationsPgTest` (m22 count tests) |
| Lots/expiry, reorder, maker-checker adjustments, transfers, issue notes, lot trace (#211) | V025, `StockControlService`, `StockControlApi` | `StockControlPgTest` |
| Issue destination and return condition custody (#236) | V026, `recordCustody`, `returnsNeedingReview` | `StockControlPgTest.issueDestinationAndReturnCondition...` |
| Medication boundary guard and closed class list (#270/#273) | V027, `domain/StockClassGuard.java`, `lib/m22-stock-classes.json`, `docs/M22_MEDICATION_BOUNDARY_GUARD.md` | `StockControlPgTest` guard tests, `tests/m22_stock_class_parity.test.mjs` |
| M22 screens S01..S05 | `OperationsWorkbench.tsx` + `StoresControlPanel.tsx` (no new routes) | tsc only in this PR |
| OpenAPI contract and parity | `contracts/openapi/medicuria-operations-m22-stores-v1.json` | `tests/test_m22_stores_openapi_parity.py` |

## 2. Genuine gaps closed in this PR

1. **GENERAL_SUPPLIES label problem (fixtures).** Existing synthetic fixtures named items "gauze", "synthetic surgical gloves", "Sterile stock cabinets", "Non-medication sterile storage bin" and a "GLV-EXP" SKU while labelling them `GENERAL_SUPPLIES`, which implied clinical consumables are general supplies. Fixtures renamed to neutral items (stationery pad, linen sheets, steel cabinets, plastic storage bin, BOX-EXP). Test data only; no behaviour change and no classification decision. The deliberate negative fixtures (syringes, IV_FLUIDS, MEDICAL_GASES, PHARMACY_STORE) are kept.
2. **Read-only classification review queue** (the open boundary questions need a human; this gives the reviewer the work list without deciding). New `GET /api/v1/operations/M22/stores/reports/classification-review` (`m22:read`, bounded limit, scope from the verified actor only): lists M22 stock items (a) with no declared class (legacy rows silently treated as `GENERAL_SUPPLIES`) and (b) whose title or SKU contains a medication-like token although the declared class is allowed. Each row carries `reasons`, `matchedTokens`, `effectiveClass` and `decision: NONE_MADE_REVIEWER_REQUIRED`. It changes and refuses nothing. Wired in OpenAPI, the BFF M22 slot (one regex alternative, shared-file lease) and a read-only table in the existing M22-S01 panel. No migration was needed (V025-V029 range: V025-V027 already used, V028/V029 left free).

## 3. Open reviewer decisions (documented, NOT decided here)

From `docs/M22_MEDICATION_BOUNDARY_GUARD.md` and CORRECTIONS_AUDIT B3:
1. Are syringes and dressings (including gauze) general stores or M13/clinical consumables? Today they are refused only when the declared class names them; a free-text title is not screened (the new queue surfaces such names for review).
2. Are medical gases and IV fluids M13-only, or a separate class with its own controls?
3. Is a bulk pharmacy store a distinct stores class or strictly M13? Currently refused.
4. Who owns the authoritative class list (M29 reference data vs code), and how are legacy class-less items reviewed and back-filled? (The default `GENERAL_SUPPLIES` for legacy rows is a convenience default, not a classification.)
5. Is the token list a sufficient net, or should only the closed list govern?

## 4. Requirement-to-source-to-test table (26 spec ids)

Status key: verified = backend behaviour exercised by an automated test on real PostgreSQL 18.6 (restricted role) and no known open gap in this requirement; partial = built but evidence or behaviour incomplete (reason given); blocked = needs an external reviewer, test lane or decision. No register status was changed from `unverified` (that needs independent review).

| Spec id | Source paths | Test paths | Status |
|---|---|---|---|
| M22-SPEC-LIFECYCLE | ModuleCatalog M22 (QUARANTINED -> RELEASE -> AVAILABLE -> RESERVE -> ISSUE -> RETURN, count/adjust), StockLedger, V025 | StockLedgerTest, StockControlPgTest, OperationsAuthorityPgIntegrationTest | partial: non-serviceable returns are only flagged; disposition goes through the adjustment flow (not automated); cold-chain absent |
| M22-UX-PERSONAS | `m22:*` workforce grants (create, receive, release, reserve, issue, return, count, adjust, approve, transfer, reorder, read) | grant-denial cases in StockControlPgTest | partial: grants exist; persona (storekeeper, stock approver) to grant mapping not reviewed |
| M22-UX-WORKFLOW | as lifecycle; adjustments need reason + independent approver | StockControlPgTest (adjustments, count -> adjustment) | partial: same as lifecycle |
| M22-S01-FIELDS | `/{module}/items`, `/balances`, reports/reorder, reports/expiry, classification-review | StockControlPgTest reorder/expiry; tsc | partial: no browser run of the S01 panel in this PR |
| M22-S01-ACTION | workbench item selection | tsc only | partial |
| M22-S02-FIELDS | create STOCK_ITEM, RECEIVE needs verified GRN `receiptRef` (M21), lot/expiry/supplierRef | ProcurementPgTest, StockControlPgTest lot | partial: supplier, document and inspection live on M21 GRN/QC, not captured in the M22 receipt form |
| M22-S02-ACTION | `OperationsStore.moveStock` RECEIVE | OperationsAuthorityPgIntegrationTest, StockLedgerTest | verified |
| M22-S03-FIELDS | STOCK_REQUEST workflow, APPROVE_REQUEST (maker-checker), custody unit_ref, issue note | SevenModuleWorkflowTest, StockControlPgTest issue note/custody | verified (backend) |
| M22-S03-ACTION | ISSUE/FULFIL_REQUEST, `/issue-notes/{ref}` | StockControlPgTest, OperationsAuthorityPgIntegrationTest | verified |
| M22-S04-FIELDS | transfers (source/destination bins), custody (unit, condition), quantity | StockControlPgTest transfer/custody/concurrency | verified (backend) |
| M22-S04-ACTION | `/items/{id}/transfers`, `/movements/{id}/custody` | StockControlPgTest (idempotency, 4-thread race, IDOR) | verified |
| M22-S05-FIELDS | V011 counts, adjustments (reason, approver) | OperationsIntegrationsPgTest, StockControlPgTest | partial: UI count-to-adjustment shortcut needs pasted ids (no pickers) |
| M22-S05-ACTION | `/adjustments/{id}/decision` (approver differs from requester and counter) | StockControlPgTest | verified |
| M22-PRINT-P16 | M21 GRN print data model (ProcurementPanel); M22 prints the issue note only | ProcurementPgTest | partial: goods-receipt printable belongs to M21; no M22-side render verified |
| M22-UX01 scope | screen registers, 5 screens, no duplicate routes | tests/ops_proxy_extension_slots.test.mjs | partial |
| M22-UX02 contracts | OpenAPI + permission matrix | test_m22_stores_openapi_parity.py (4 tests, 14 subtests) | partial: no independent field-dictionary review |
| M22-UX03 visual | none | none | blocked: no screenshots at registered sizes |
| M22-UX04 responsive | none for M22 panel | none | blocked: no 320px/zoom evidence |
| M22-UX05 accessibility | labelled controls, live region; WCAG audit PR automated only (see M22.json) | axe run by another PR | partial: no screen-reader check |
| M22-UX06 localization | EN/FR stock-class selector and refusals; headings bilingual | m22_stock_class_parity.test.mjs | partial: table keys and many labels EN only |
| M22-UX07 workflow paths | stale, denied, replay, race, rejection | StockControlPgTest | partial: timeout/offline not tested |
| M22-UX08 security | scope from verified actor; forced RLS; cross-facility checks; wrong-role | StockControlPgTest (incl. new report scope test) | partial: proxy expiry/export control not tested here |
| M22-UX09 clinical safety | medication boundary guard only | StockControlPgTest | blocked: qualified review and the M13 boundary decisions (Issue #71) |
| M22-UX10 operations | none | none | blocked: no representative-load, outage or recovery test; not run against a deployed API |

Denominators: verified 6 / partial 16 / blocked 4 / total 26.

## 5. Tests run (exact)

* Environment: Windows, JDK 25.0.5+8, Maven 3.9.16, Docker container `m26-pg` PostgreSQL 18.6, own database `w8_m22_338` (all `services/operations-core/db/migration/V0*.sql` applied in order with ON_ERROR_STOP; dropped afterwards), runtime role `medicuria_operations_runtime` (NOSUPERUSER NOBYPASSRLS, non-owner), `MEDICURIA_OPS_PG_TEST=1`.
* `mvn -B -ntp -q test` in `services/operations-core`: 201 tests, 0 failures, 0 errors, 0 skipped (surefire XML summed). `StockControlPgTest` 15/15 (14 existing + 1 new `classificationReview...`), `StockLedgerTest` 4/4.
* `python -m pytest tests/test_m22_stores_openapi_parity.py`: 4 passed, 14 subtests passed.
* `node --test tests/ops_proxy_extension_slots.test.mjs tests/m22_stock_class_parity.test.mjs`: 6 passed.
* `tsc -p` (scratch tsconfig over `m22-stock-class.ts`, `OperationsWorkbench.tsx`, `StoresControlPanel.tsx`): 0 errors.
* `tools/verify_module_acceptance.py` (errors: []), `tools/refresh_acceptance_status.py --check` (40 modules reconcile), `tools/check_acceptance_pr_updates.py origin/main` (accounting passed), `tests/test_mega600_registers.py` (11 passed).
* Not run: Chromium smoke/browser tests for the M22 panel, load tests, hosted CI beyond what GitHub runs on the PR head.

## 6. Dependencies

M21 verified goods receipt (`receiptRef`) gates RECEIVE; M29 owns the future authoritative class list; M13 owns all medication stock; operations-core needs OIDC (`MEDICURIA_OPS_OIDC_ISSUER`, `MEDICURIA_OPS_OIDC_AUDIENCE`), DB (`MEDICURIA_OPS_JDBC_URL`, `MEDICURIA_OPS_DB_USERNAME`, `MEDICURIA_OPS_DB_PASSWORD`, `MEDICURIA_OPS_DB_RUNTIME_ROLE`) and live workforce grants.

## 7. Blocked vs unblocked workflows

Unblocked (engineering): register non-medication stock item with a closed-list class; QC release; receive against a verified GRN; reserve/issue/release/return; lot expiry (set once) and expiry/reorder reports; bin transfer; reason-coded maker-checker adjustment and count-to-adjustment; issue note and lot trace; issue destination and return condition; classification review queue.
Blocked/open: cold-chain (see section 8), disposition of non-serviceable returns (flag only), medication and clinical consumables (M13), authoritative class list, persona review, UX03/04/09/10 evidence.

## 8. SAFE TO ENABLE IN SYNTHETIC-DATA TESTING ONLY

Prerequisites for all rows: isolated test deployment, synthetic fixtures only, migrations V001..V027 applied, runtime role non-owner NOBYPASSRLS, operations-core OIDC and DB settings above, and workforce grants for the named `m22:*` permission issued to synthetic users. No feature flag gates M22; enablement is by grants.

| Flow | Config needed |
|---|---|
| Register STOCK_ITEM with class from the closed list | `m22:create`; class one of GENERAL_SUPPLIES, HOUSEKEEPING, LINEN, STATIONERY, MAINTENANCE_SPARES |
| QC release, receive (needs a verified M21 goods receipt reference), reserve, issue, release, return | `m22:release`, `m22:receive`, `m22:reserve`, `m22:issue`, `m22:return`; M21 GRN fixture |
| Lot expiry (set once), reorder level, expiry and reorder reports | `m22:receive` (lot), `m22:reorder` (reorder level), `m22:read` (reports) |
| Bin-to-bin transfer | `m22:transfer` |
| Adjustments (maker `m22:count`, approver `m22:adjust` who is a different user) and count review | grants for two distinct synthetic users |
| Issue note, lot trace, custody (unit and return condition), returns-review report, classification-review report | `m22:read` (custody needs `m22:issue`/`m22:return`) |

## 9. DISABLED / NOT ENABLEABLE

| Flow | Reason |
|---|---|
| Any medication, IV fluid, medical gas, vaccine, sterile clinical consumable, pharmacy store stock | Issue #71 / M13; guard refuses by design; classification decisions (section 3) open |
| Cold-chain monitoring (temperature excursions, quarantine on excursion) | Not implemented: requires reviewed temperature limits (clinical/pharmacy input, not invented) and a device feed (M25/M36, Issue #71 for M36). No safe interface exists to enable |
| Automated disposition of non-serviceable returns | Not implemented: only flagged; disposition today is a manual reason-coded adjustment or QUARANTINE_REVIEW follow-up |
| Supplier/ERP posting from stores | M21 owns; missing external input |
| Production use of the legacy default class | Open decision 4 |

## 10. What the independent reviewer must verify

1. Decide the five boundary questions (section 3) and the owner of the class list; confirm or replace the token list and the legacy default.
2. Review the classification-review queue output on representative synthetic data and confirm it does not leak or imply a classification.
3. Re-run the PostgreSQL suite on a clean database and confirm restricted-role behaviour (FORCE RLS on every table, cross-cell and cross-facility cases).
4. Persona-to-grant mapping (storekeeper, stock approver) and separation of duties for adjustments.
5. Browser, responsive, accessibility and EN/FR evidence for the M22 screens (not produced here).
6. That no acceptance status was moved without evidence (all remain `unverified` in the registers).
