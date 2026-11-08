# M19 Charges, invoices, cashier and payment reconciliation - source recovery refresh (2026-11-08)

**Status: source UNKNOWN / not recovered. This dossier is NOT module completion.** No billing, pricing, tariff, tax, claims, ledger, payment or refund code, migration, API or screen was written. Implementation needs independent Issue #71 review and an explicit module-specific authorization from the integration lead (register `implementationAuthorization`: `source_recovery_and_requirements_only_until_independent_review_and_explicit_implementation_authorization`; `executionStage`: `reserved_after_issue_71_recovery_review`).

Baseline: `origin/main` `0769236e51c4a677f3839bc09603113d22b83edb`, 147 remote branches, 3394 tracked paths. This refreshes (does not replace) `docs/program/mega600/M19_EVIDENCE_DOSSIER_2026-11-07.md` and `registers/mega600/{M19,recovery-scan}.json`, which scanned at `3eb2894`; main has since advanced 183 commits.

## 1. Specification (authority)
* Architecture v2.1 line 336: owner Revenue / service, wave A; lifecycle `calculated -> posted -> invoiced -> settled`, refund/reversal/dispute branches, balanced ledger.
* Architecture H03 (line 410): duplicate payment controlled by stable business IDs and idempotency; proof = response-loss and crash-position tests.
* UIUX Master v1.1 lines 784-798 and workflow W07 (line 1111): personas cashier, billing officer, finance approver; gateway timeout is "unknown pending status lookup", no second charge; refunds through M19-S06; insurance flow belongs to M20.

## 2. Canonical screens (registers/canonical-screens.json, UIUX Master)
| ID | Name | Layout | Primary action | Exists in code? |
|---|---|---|---|---|
| M19-S01 | Billing account | D | Review draft invoice | route registered only |
| M19-S02 | Charge capture | F | Post charge | route registered only |
| M19-S03 | Invoice review and issue | X | Issue invoice | route registered only |
| M19-S04 | Cashier payment | F | Submit payment | route registered only |
| M19-S05 | Payment receipt | D | Print receipt | route registered only |
| M19-S06 | Refund and reversal | X | Submit authorized reversal | route registered only |
| M19-S07 | Cashier shift reconciliation | X | Close reconciled shift | route registered only |
Screen status in registers is `route_registered_domain_adapter_missing`. Navigation entry exists (`packages/ux-core/src/navigation.ts`: `revenue`, `/workforce/revenue`, modules M19+M20); `apps/web/app/ui/catalog/SpecificScreenPreview.tsx` lists M19 only in the patient-scope module set (presentation scaffold). Printables registered (catalog only, no generator): P10 Invoice, P11 Payment receipt, DOC-M19-03..09 (commit `1a271c3`). Related but not M19: M18-S08 patient bills and payments (patient portal, depends on M19 data).

## 3. What source exists vs is missing
**Exists (non-implementation):** canonical module/screen/ownership registers; UI route registration and navigation entry; print template catalog entries; prior dossier + MEGA-600 checkpoint register (commit `6a4ca9f`); shared platform primitives M19 would have to reuse (identity/grant admission, FORCE RLS pattern, maker-checker, immutable audit, outbox, idempotency commands tables as in services/audit-core, operations-core).

**Re-scan of main (this session):** no file path contains billing/invoice/cashier/charge/m19 outside registers and docs (path hits are unrelated ledgers: Outbox/Idempotency/Stock ledgers, batch-ledger tests). Content hits in services are all other modules' contexts:
* `services/operations-core` (ModuleCatalog, OperationalRules `M21:REQUISITION:MATCH` requires `invoiceRef`, migrations V002/V004/V012, connectors): M21 procurement supplier-invoice matching - a supplier-side reference, not patient billing.
* `services/hr-payroll-core/.../Api.java`: "payment reconciliation" wording in M24 payroll.
* `services/analytics-core` test: synthetic "invoices" FINANCIAL source and `billed.total` metric used to test M33 metric governance - fixtures, not billing data.
* Git history (`git log --all --grep` for M19/billing/cashier): only the two commits above (template catalog, prior dossier). No added file whose name contains billing/invoice/cashier on any ref.
**Missing (everything functional):** charge/tariff catalog and pricing source, charge capture and posting, invoice aggregate and issue workflow, tax configuration, payer allocation, cashier payment and receipt numbering, payment gateway adapter and unknown-status lookup, refund/reversal/dispute with lineage, cashier shift reconciliation, balanced double-entry ledger, migrations/schema, services, tests, screen adapters, printable generators, outbox events to M20/M18/M33.

## 4. Requirements mapping (spec -> would-be build, all UNAUTHORIZED)
| Requirement | Reuse | Gap / external input needed |
|---|---|---|
| Lifecycle calculated->posted->invoiced->settled | pattern of versioned state machine + invalid-transition rejection | state/event definitions to be authorized |
| Balanced ledger | none exists | accounting model, chart of accounts, rounding/currency rules (finance policy, not invented here) |
| Approved tariff, discount basis, tax | M29 configuration (hint) | tariff/tax content is hospital/jurisdiction data; cannot be invented |
| Idempotent payment (H03), gateway timeout unknown (W07) | idempotency commands pattern | payment provider contract and sandbox; provider acknowledgements are external |
| Refund/reversal with lineage and approvals | maker-checker pattern | approval thresholds are policy |
| Cashier shift reconciliation | M01 shift admission (hint) | cash handling policy |
| Insurance/claims | M20 (also source-unknown) | out of scope |
| Patient/encounter linkage | M01, M04 | interface contracts |
| Audit/outbox | M34 audit, shared outbox | event contracts |

## 5. Open questions for the Issue #71 reviewer
1. Does any other repository, machine, archive or chat checkpoint hold M19 source to recover before authorizing a rebuild?
2. Is M19 in scope for the first release, and which payment provider(s), currencies and tax regimes apply?
3. Who owns tariff/chart-of-accounts content and approval thresholds?
4. Confirm M19/M20 build order (M20 claims depend on M19 invoices).

## 6. Verification limits
Searches were `git grep`/`git ls-tree`/`git log --all` over the local object database of 147 remote refs. Private branches, unpushed work and other repositories are out of reach. Absence of a filename is not proof nothing was built elsewhere. No tests were run (docs only).
