# M21 Procurement and supplier management - Issue #338 gap and evidence (2026-11-08)

Module: M21 (services/operations-core). Worker: M21 worker. Branch: `w/m21-issue338`. Started from origin/main `976325009555ca6c219f61a9bc0a1b5d76a06b80` (unchanged at commit time).
Source commit for all test results below: `ae23b98ac0c272eed05c4587e1b5af217b322054` (code + tests; later commits on the branch only add this document). PR: see the PR for this branch (head SHA is reported in the PR body and the worker report).

This is ENGINEERING evidence only. No clinical, security, financial, regulatory or production acceptance is claimed, no independent reviewer has signed anything, and every requirement in `registers/acceptance/modules/M21.json` stays `unverified`.

## 0. Recovery first (nothing re-implemented)

| Area | Recovered from main (not touched except where stated) |
|---|---|
| Lifecycle requisition -> approved -> ordered -> received -> matched -> closed, supplier qualify/suspend/requalify | `ModuleCatalog.java` (M21 block), `OperationWorkflow`, `OperationsStore`, V004/V020 |
| Requisition lines, GRN, supplier invoice, three-way match, atomic budget commitment | `ProcurementService`, `ProcurementGuards`, V020 |
| Quotations, conflict-of-interest declarations, returns to supplier, supplier qualification documents, summary report | `ProcurementExtService`/`ProcurementExtApi`, V021 (#239) |
| Database separation-of-duties triggers | V022 + `ProcurementSodDbPgTest` (PR #313, `w/m21-db-sod`, state MERGED at 2026-11-08T10:21:42Z; nothing to merge in) |
| PO / GRN printable data models (P15 / P16) | `ProcurementService.document` (template status `BLANK_SPECIMEN_UNAPPROVED`) |
| Screens | `OperationsWorkbench.tsx` (+ `ProcurementPanel.tsx`, `ProcurementExtPanel.tsx`), `operations-screen-flows.json`, BFF proxy slot M21 |

## 1. Remaining-gap evaluation (the six gaps named in the assignment, plus the policy)

| Gap | Decision | Where | Notes |
|---|---|---|---|
| Minimum quote count | Governed configuration, NOT a constant | V023 `procurement_policy`, `ProcurementGuards.requireMinimumQuotations`, `POST/GET /policy` | Empty / no row / `min_quotes NULL` = not enforced (documented, tested). No default shipped (parity test forbids a numeric DEFAULT). Range when set is 1..20. MAKER-CHECKER (coordinator decision on #345): `POST /policy` only PROPOSES a version; a different actor must `POST /policy/{version}/activate`. Enforced in the service AND by DB trigger `m21_policy_activation_check` (activator <> proposer, activations move forward only). Proposals, activations and audit rows are immutable (no UPDATE/DELETE grant, plus trigger that also stops the table owner). Every proposal and activation writes a row (actor, reason, version, min_quotes) to append-only `procurement_policy_audit` via AFTER INSERT triggers in the same transaction, so direct SQL cannot skip it. Permission `m21:configure` is only a name here; it is granted to no one. Counts only unexpired quotations in the requisition currency. |
| Contracts | Implemented as an evidence register only | V024 `procurement_supplier_contracts`, `POST/GET /suppliers/{id}/contracts` | Records reference, currency, optional ceiling, validity window; flags expired / not-yet-valid. Deliberately NOT enforced at ORDER (no approved hospital rule exists to enforce). |
| RFQ comparison | Implemented (read-only) | `GET /{itemId}/quotation-comparison` | Facts and rank among comparable quotes (same currency, unexpired); `awardDecision: APPROVER_DECISION_NOT_AUTOMATED`. Recommends nothing. |
| Budget commitment report | Implemented (read-only) | `GET /reports/budget-commitments` | Per cost centre limit / committed / remaining plus commitment rows and a `reconciled` flag that exposes drift between `committed_minor` and the commitment ledger. |
| Supplier performance | Implemented as facts only | `GET /reports/supplier-performance` | Orders, spend, received / accepted / returned quantities, accepted share. No score, rating or threshold. On-time delivery is NOT reported because no promised delivery date is stored. |
| E-invoicing / ERP seams | Fail-closed seam, no adapter | `GET /integrations/status`, `POST /integrations/{seam}/dispatch` (E_INVOICE, ERP, CREDIT_NOTE) | Dispatch is authorised (`m21:close`) then always refused with 503 `external_integration_not_connected`; nothing is written to outbox / audit (tested). Dispatch is intentionally NOT proxied by the BFF. |
| Credit-note flow | Remains `NOT_CONNECTED_FAIL_CLOSED` | existing `returns` payload marker + `CREDIT_NOTE` seam above | Returns are recorded; no credit note is issued or posted anywhere. |

## 2. Requirement -> source -> test -> status (27 requirements in `registers/acceptance/specifications/M21.json`)

Status vocabulary used here (this document, not the acceptance register): VERIFIED-ENG = backend and database behaviour exercised by a real local test at the source commit; PARTIAL = implemented or partly exercised, with a stated remaining part; BLOCKED = needs an external input or review; NOT-EVIDENCED = nothing produced by this worker.

| # | Requirement id | Source paths | Test paths | Status |
|---|---|---|---|---|
| 1 | M21-SPEC-LIFECYCLE | ModuleCatalog.java, OperationWorkflow.java, ProcurementGuards.java, V020-V024 | ProcurementPgTest, ProcurementExtPgTest, ProcurementGovernancePgTest, ProcurementSodDbPgTest, OperationsBusinessPgIntegrationTest | VERIFIED-ENG (orderer/receiver/payer separations are not implemented in code or DB, so not enforced) |
| 2 | M21-UX-PERSONAS | permission strings `m21:*` in ModuleCatalog / services; WorkforceAdmission (grants table) | capability_denied cases in the PG tests | PARTIAL (personas map to grant permissions; persona-to-role provisioning is an external workforce feed) |
| 3 | M21-UX-WORKFLOW | same as 1; maker-checker in OperationWorkflow + V022 | ProcurementPgTest, ProcurementSodDbPgTest | VERIFIED-ENG at API/DB level (web path not run here) |
| 4 | M21-S01-FIELDS | operations-screen-flows.json M21-S01; OperationsWorkbench.tsx | operations_screen_catalog.test.mjs | PARTIAL (no `urgency` or explicit department field; costCentre stands in; needs hospital vocabulary) |
| 5 | M21-S01-ACTION | OperationsWorkbench.tsx (open / create record) | operations_screen_catalog.test.mjs | PARTIAL (not browser-run by this worker) |
| 6 | M21-S02-FIELDS | ProcurementPanel.tsx (lines), flows M21-S02 | ProcurementPgTest (lines) | PARTIAL (no delivery-need or justification-specific field; `description` only) |
| 7 | M21-S02-ACTION | SUBMIT transition + guards | ProcurementPgTest | PARTIAL (API verified, UI not browser-run) |
| 8 | M21-S03-FIELDS | ProcurementExtPanel.tsx, quotation-comparison endpoint (new) | ProcurementExtPgTest, ProcurementGovernancePgTest | PARTIAL (comparison endpoint has no screen yet) |
| 9 | M21-S03-ACTION | APPROVE + conflict guard + V022 | ProcurementExtPgTest, ProcurementSodDbPgTest | PARTIAL (API/DB verified, UI not browser-run) |
| 10 | M21-S04-FIELDS | ProcurementService.document PO; flows M21-S04 | ProcurementPgTest (printable) | PARTIAL (no payment terms or delivery dates are stored) |
| 11 | M21-S04-ACTION | ORDER transition, budget commit, min-quote guard (new) | ProcurementPgTest, ProcurementGovernancePgTest | PARTIAL (API/DB verified, UI not browser-run) |
| 12 | M21-S05-FIELDS | ProcurementPanel.tsx (GRN, invoice, match) | ProcurementPgTest | PARTIAL |
| 13 | M21-S05-ACTION | RECEIVE / MATCH / CLOSE + three-way match | ProcurementPgTest | PARTIAL (API/DB verified, UI not browser-run) |
| 14 | M21-S06-FIELDS | supplier fields, documents panel, contracts endpoint (new) | ProcurementExtPgTest, ProcurementGovernancePgTest | PARTIAL (contracts have no screen yet) |
| 15 | M21-S06-ACTION | QUALIFY / SUSPEND / REQUALIFY with evidence | OperationsBusinessPgIntegrationTest, ProcurementSodDbPgTest | PARTIAL (API/DB verified, UI not browser-run) |
| 16 | M21-PRINT-P15 | ProcurementService.document (PO) | ProcurementPgTest | PARTIAL (data binding only; template is an UNAPPROVED specimen) |
| 17 | M21-PRINT-P16 | ProcurementService.document (GRN) | ProcurementPgTest | PARTIAL (same) |
| 18 | M21-UX01 Scope | canonical screens + flows | operations_screen_catalog.test.mjs | PARTIAL |
| 19 | M21-UX02 Contracts | contracts/openapi/medicuria-m21-*.json | test_m21_procurement_openapi_parity.py, ..._ext_..., ..._governance_... | PARTIAL (route/method/security parity only; DTO schemas outstanding) |
| 20 | M21-UX03 Visual | - | none by this worker | NOT-EVIDENCED |
| 21 | M21-UX04 Responsive | docs/certification/WCAG_AUDIT_2026-11-08.md (other PR) | none by this worker | PARTIAL (inherited, automated only) |
| 22 | M21-UX05 Accessibility | same | none by this worker | PARTIAL (inherited, automated only; no assistive-technology testing) |
| 23 | M21-UX06 Localization | ProcurementExtPanel bilingual labels; workbench EN/FR switch | none by this worker | PARTIAL (ProcurementPanel is largely EN; native review pending) |
| 24 | M21-UX07 Workflow paths | guards (stale, replay, denied) | PG tests | PARTIAL (no offline path, no timeout test) |
| 25 | M21-UX08 Security | RLS FORCE, grant admission, no request-supplied scope | cross-cell / cross-facility, wrong-role, forged-scope SQL cases in all four PG tests | PARTIAL (API + DB level; no proxy-expiry or export-control test) |
| 26 | M21-UX09 Clinical safety | n/a (non-clinical module) | - | BLOCKED (needs a qualified reviewer to record not-applicable) |
| 27 | M21-UX10 Operations | - | no load, outage or recovery run | PARTIAL (functional integration only) |

Denominator: VERIFIED-ENG 2 / PARTIAL 23 / BLOCKED 1 / NOT-EVIDENCED 1 / total 27. Nothing is claimed beyond that.

## 3. Test commands and real results

Environment: Windows 10, JDK 25.0.5+8, Maven 3.9.16, PostgreSQL 18.6 (Docker `m26-pg`, port 15432), database `w21_m21` created for this worker (dropped afterwards), all V001-V024 operations-core migrations applied in order as in CI, runtime role `medicuria_operations_runtime` (LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS; non-owner; FORCE RLS on every table). Env: `MEDICURIA_OPS_PG_TEST=1` and the `MEDICURIA_OPS_TEST_*` variables of `five-operational-integrations-ci.yml` pointed at `w21_m21`.

| Command (cwd) | Result at `ae23b98a` |
|---|---|
| `mvn -o test -Dtest='Procurement*'` before changes (services/operations-core) | ProcurementPgTest 6, ProcurementExtPgTest 1, ProcurementSodDbPgTest 7: 14 run, 0 failures (baseline) |
| `mvn -o test -Dtest=ProcurementGovernancePgTest` (re-run after the maker-checker change; the policy test now also covers proposer!=activator in service and by direct SQL, immutability for runtime role and owner, forward-only activations, audit rows, forged scope) | 7 run, 0 failures, 0 skipped |
| `mvn -o test` (whole operations-core, after maker-checker change) | 207 run, 0 failures, 0 errors, 0 skipped |
| `python -m unittest tests/test_m21_procurement_governance_openapi_parity.py tests/test_m21_procurement_ext_openapi_parity.py tests/test_m21_procurement_openapi_parity.py tests/test_operations_openapi_parity.py` | 20 run, OK |
| `python -m pytest -q tests/test_mega600_registers.py` | 11 passed |
| `node --test tests/ops_proxy_extension_slots.test.mjs tests/operations_screen_catalog.test.mjs` | 4 pass, 0 fail |
| `python tools/verify_module_acceptance.py`, `python tools/refresh_acceptance_status.py --check`, `python tools/check_acceptance_pr_updates.py origin/main` | all passed (exit 0) |

New governance test cases (ProcurementGovernancePgTest, 7): policy empty-default / validation / idempotent replay / versioning / tenant isolation / direct-SQL UPDATE and DELETE refused (42501) / no-scope session sees 0 rows / forged-scope INSERT refused by RLS WITH CHECK; policy enforced at ORDER only when configured (expired and foreign-currency quotes do not count; clearing the policy switches the rule off); comparison ranking incl. ties and expired; contracts idempotent / conflict / wrong role / requisition-is-not-a-supplier / cross-cell / append-only; budget and supplier-performance reports reconcile to receipts, returns and commitments, drift flagged, foreign scope empty, wrong role refused; fail-closed seams write nothing (outbox and audit counts unchanged) and map to HTTP 503; 8 concurrent policy writers produce contiguous unique versions and only `concurrent_conflict` losers.

A finding fixed during testing: `SELECT ... FOR UPDATE` on `procurement_policy` is refused for the append-only runtime role (needs UPDATE privilege); the version race is resolved by the `UNIQUE(cell,facility,version)` constraint instead.

Not run by this worker: browser/Chromium smoke, axe, screenshots, hosted CI (see the PR for the CI state on the exact head), load or outage tests.

## 4. Dependencies

* Two distinct workforce actors holding `m21:configure` are needed to change the policy (none granted by this PR).
* Workforce grants table `medicuria_operations.workforce_grants` must contain the `m21:*` permissions per actor (new: `m21:configure` for the policy). Its provisioning feed is outside this PR.
* OIDC issuer/audience for operations-core (`MEDICURIA_OPS_OIDC_ISSUER`, `MEDICURIA_OPS_OIDC_AUDIENCE`) and the web BFF variables (`MEDICURIA_OPS_OIDC_*`, `MEDICURIA_OPS_WEB_ORIGIN`, `MEDICURIA_OPS_API_ORIGIN`).
* Hospital decisions still needed: minimum quotation count (if any), urgency and delivery-need vocabularies, payment terms, PO / GRN template approval, any ERP / e-invoice / credit-note provider and legal basis.

## 5. Blocked vs unblocked workflows

Unblocked (engineering, synthetic): requisition -> approve -> order -> receive -> match -> close; lines; GRN; invoice; budget commitment; quotations, comparison and conflict declarations; returns; supplier qualification and documents; contracts register; reports; P15 / P16 specimen data models.
Blocked: external ERP / e-invoice / credit-note exchange (no adapter by design); release of P15 / P16 as approved hospital documents; any orderer / receiver / payer segregation beyond what is coded; UI for the new governance endpoints; on-time delivery reporting (needs promised-date data model).

## 6. SAFE TO ENABLE IN SYNTHETIC-DATA TESTING ONLY

All flows run against synthetic data on a disposable database. Nothing here contacts an external system.

| Flow | Exact configuration needed |
|---|---|
| Requisition lifecycle, lines, GRN, invoice, three-way match, close | Apply V001-V024; runtime role as above; operations-core with `MEDICURIA_OPS_JDBC_URL`, `MEDICURIA_OPS_DB_USERNAME`, `MEDICURIA_OPS_DB_PASSWORD`, `MEDICURIA_OPS_OIDC_ISSUER`, `MEDICURIA_OPS_OIDC_AUDIENCE`; synthetic workforce grants with `m21:create/submit/approve/order/receive/match/close/qualify/read`; a row in `procurement_budgets` per cost centre and currency (missing budget fails closed at ORDER); a QUALIFIED synthetic supplier with its evidence row |
| Quotations, conflict declarations, comparison | Same; permission `m21:create` to record, `m21:approve` to declare, `m21:read` to compare |
| Minimum-quotation policy | OFF by default. To exercise: grant two different synthetic actors `m21:configure`; one `POST /api/v1/operations/M21/procurement/policy {"minQuotes":N,"reason":"..."}` (N synthetic), the other `POST .../policy/{version}/activate {"reason":"..."}`; clear with a proposal of `{"minQuotes":null,...}` activated the same way. Do not treat any N as a hospital rule |
| Returns, supplier documents, contracts (`m21:qualify`), summary / budget / performance reports | Same base configuration |
| P15 / P16 data models | Same; output carries `templateStatus: BLANK_SPECIMEN_UNAPPROVED`; use for layout checks only |
| Fail-closed seams (`/integrations/status`, `/dispatch`) | Same; expect `NOT_CONNECTED_FAIL_CLOSED` and 503 |
| Web workbench screens M21-S01..S06 | BFF env above; screens use only the existing workbench; new governance endpoints are reachable through the BFF (GET policy, comparison, contracts, two reports, seam status; POST policy and contracts) but have NO screen yet |

## 7. DISABLED / NOT ENABLEABLE

| Flow | Reason |
|---|---|
| E-invoice, ERP posting, credit-note issue | Missing external input: no provider, credentials, schema or legal basis; seam refuses by design; dispatch not proxied |
| Approved release of P15 / P16 | Missing configuration / approval: templates are unapproved specimens (hospital document approval required) |
| Enforcing any minimum quote count in a hospital | Missing hospital policy decision; leave unset |
| Contract-based ordering limits | No approved rule; register is evidence only |
| Supplier scoring / on-time delivery | No approved scoring rule; no promised-date data |
| Governance screens (policy, comparison, contracts, reports) | UI not built in this PR |
| Orderer / receiver / payer separation | Not implemented in code or DB; would need a hospital rule first |
| Anything with real patient or real supplier data | Out of scope (Issue #338: synthetic only). M21 handles no patient data |

## 8. What the independent reviewer must verify

1. Apply V001-V024 to a clean PostgreSQL 18.6 and confirm every `medicuria_operations` table is FORCE RLS and the runtime role is non-owner NOBYPASSRLS; re-run `ProcurementGovernancePgTest` and the full suite from a clean checkout.
2. That V023 ships no policy value and an unconfigured facility still orders without quotations (test `minimumQuotationPolicyIsEnforcedAtOrderOnlyWhenConfigured`).
3. That `requireMinimumQuotations` cannot be bypassed by the order of operations (it runs inside the ORDER transaction after the existing quotation match) and that clearing the policy requires `m21:configure`.
4. That reports apply no thresholds or scores and that the comparison never selects or recommends a supplier.
5. That `dispatch` writes nothing and no client or adapter code exists on that path (also guarded by the Python parity test).
6. Maker-checker and audit for policy changes (added per coordinator decision): confirm trigger `m21_policy_activation_check`, immutability triggers and the `procurement_policy_audit` trail; confirm `m21:configure` is granted to nobody until the hospital designates roles (the same permission is used for propose and activate; separation is by actor).
7. The UI gaps in section 2 against the UX master, then run browser, axe and EN/FR native review (none done here).
8. Hosted CI on the exact PR head.

Shared-file edits (minimal hunks, documented leases): `apps/web/app/api/operations/proxy/[...segments]/route.ts` inside `proxy slot M21` only; `.github/workflows/m21-m22-contract-parity.yml` (one test path appended); `OperationsErrors.java` (one status-code case for 503). Migrations V023 / V024 are inside the reserved M21 range; collision scan against origin/main and all open PRs found no V023 / V024.

## 9. Order and receipt wording (2026-12-03, commit `cdea9fb3391fc482d75310b03b9059ee11f58e08`)
Fault found by the #517 audit: the P15 and P16 responses called a real order or receipt a `SPECIMEN_DATA_BINDING`, and the screen buttons said "specimen". The word mixed two facts: the content is recorded, and the print template is not approved.

* `contentStatus` (new) says what the content is: `RECORDED_ORDER` or `RECORDED_RECEIPT`.
* `templateStatus` stays `BLANK_SPECIMEN_UNAPPROVED`. It is the catalog's own status for the template, and the issuance gate still refuses it.
* `releaseStatus` is `NOT_APPROVED_FOR_RELEASE`, and `validAsOriginal` (new) is always `false`. There is no approval or issuing path that could change them.
* The screen warning is fixed English and French text. It no longer depends on a server value, so a missing or changed status cannot remove it.

No stored row holds these values, so there is no migration. `contentDigest` covers the status fields, so its value for an unchanged order differs from the value before this change; nothing stores or compares it.

Tests on synthetic data, PostgreSQL 18.6, restricted runtime role, Java 25. Before the fix `ProcurementPgTest` had 1 failure in 6 (`contentStatus` was null) and the new web test failed. After: `mvn -o test -Dtest='Procurement*'` 27 run, 0 failures, 0 skipped; `node --test tests/m21_governance_screens_web.test.mjs tests/ops_lang_parity.test.mjs` 16 pass; `test_m21_procurement_openapi_parity.py` 3 pass; TypeScript check of the two changed components 0 errors; `structured_staff_detail.browser.mjs` in Chrome 24 assertions. Not run: the installed web application, a printed page, and the whole operations-core suite. The changed French text is in the review queue and is not reviewed. Approval of the P15 and P16 templates is still a hospital decision.

## Shared controls and text size (2026-12-03)

Inside the workforce and platform shells, the shell header owns the language switch and Sign out. M21-S02 no longer repeats them; Refresh stays. A page without the shell keeps its own controls. Panel headings (h3, h4, h5) are 20 pixels, and the installed text-size audit now measures headings.

`node tests/shared_ux_states.browser.mjs` (real Chrome, synthetic replies, EN and FR, 320 and 1440 pixels) passed 131 assertions. The same test fails on the previous source. This is author-run evidence only: no live service, no independent review, and the acceptance matrix stays unverified.

## Facility settings (3 December 2026)

Values that a hospital chooses are now settings of the facility, edited in M21-S01 under Hospital settings (operations-core V200). Reading uses `GET /api/v1/operations/M21/facility-settings`; changing uses `POST /api/v1/operations/M21/facility-settings/{key}` and needs `m21:configure`, the current version and a reason. No saved value means the default below, which is the value that was fixed in code. The next request uses a change. The previous value, reason and person are kept in a permanent history in the same transaction.

- `return_reasons`: DAMAGED, WRONG_ITEM, EXCESS, QUALITY, OTHER (must keep none). Basis: Value fixed in code before this change; unchanged until an administrator saves another one.
- `supplier_document_kinds`: REGISTRATION, TAX, QUALIFICATION, INSURANCE, CONTACT, OTHER (must keep none). Basis: Value fixed in code before this change; unchanged until an administrator saves another one.

The operations audit and outbox tables need a work item, so the setting history table is the audit record, as for the M21 policy and the M37 settings.

Evidence: PostgreSQL 18.6 with the restricted runtime logins, full service test runs with 0 failures and 0 skipped: operations-core 465, reliability-core 31, offline-sync-core 44, integration-management-core 49. Web type check clean; tests/facility_settings_web.test.mjs 8 of 8. Author-run, synthetic data, not independently reviewed. Rendered browser check not run. New French text is unreviewed. Full inventory: docs/program/handoffs/audit-2026-12-02/HARDCODED_VALUES.md.
