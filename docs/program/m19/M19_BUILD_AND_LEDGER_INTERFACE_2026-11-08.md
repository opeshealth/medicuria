# M19 Charges, invoices, cashier and payment reconciliation: build record and published ledger interface (2026-11-08)

**Built at the product owner's direction. Source for this module was unknown (Issue #71). DO NOT MERGE until the independent Issue #71 reviewer has authorized it. Not claimed complete.**

Builds on `docs/program/recovery/M19_SOURCE_RECOVERY_2026-11-08.md` (no prior M19 source existed). Spec: Architecture v2.1 line 336 (lifecycle `calculated -> posted -> invoiced -> settled`, refund/reversal/dispute branches, balanced ledger), H03 (idempotent payment, response-loss and crash-position proof), UI/UX Master v1.1 lines 784-798 and W07.

## Where it lives
* Service: `services/operations-core`, package `org.medicuria.operations.billing` (own package; no shared operations class was edited). Migrations `V120`-`V123` (24 `m19_*` tables at that point; the module now has 30 `m19_*` tables after `V124` print templates/documents (+2) and `V125` outbox relay (+4), counted by `CREATE TABLE` per migration and on a freshly migrated database; V126-V129 add none; all FORCE RLS, runtime role has no ownership and no `BYPASSRLS`).
* HTTP: `/api/v1/operations/M19/billing/**`. Every POST needs `Idempotency-Key` (UUID). Admission is the same revocable, shift-bounded workforce grant model as the other operations modules, restricted to `m19:*` grants (`BillingAdmission`). No identity provider or patient-identity contract is invented: `patientRef` / `encounterRef` are opaque UUIDs supplied by the verified caller.
* Web: `apps/web/components/m19`, `apps/web/lib/m19`, own proxy `apps/web/app/api/m19/proxy/[...segments]`, page `/workforce/revenue/billing` (screens M19-S01..S07 as tabs plus Setup). EN/FR, loading/empty/error/forbidden/not-configured states, native `<dialog>` confirmations for dangerous actions.

## Lifecycle and invariants (database-enforced, not only service-enforced)
* Charge: `CALCULATED -> POSTED -> INVOICED`, `POSTED -> REVERSED`, `INVOICED -> POSTED` (invoice cancelled). Price comes only from an ACTIVE, approved, effective-dated tariff entry; none configured = `tariff_not_configured` (HTTP 422). Discount: separate independent approver, recorded basis reference. Zero-value charges are refused (cannot be posted to a balanced ledger).
* Invoice: `DRAFT -> ISSUED -> SETTLED`, `DRAFT|ISSUED -> CANCELLED`, `SETTLED -> ISSUED` only when a refund reopens the balance. The issuer must differ from the drafter. Invoice numbers are gap-free (row-locked counter in the issuing transaction); cancelled drafts consume none.
* Ledger: append-only journals; deferred constraint triggers require every journal to balance (debits = credits, at least two lines) at commit; lines can only be added in the journal's own transaction; POSTED charge, CONFIRMED payment and SETTLED refund each require their journal in the same transaction. Reversals are mirror journals linked by `reverses_journal_id`.
* Payment (H03): unique stable `businessKey` per facility, so a lost response / retry can never create a second charge or receipt. Gateway tenders are two-phase (row committed as `INITIATED`, provider called outside any transaction, outcome recorded). Timeout, error, crash or unconfirmed amount -> `UNKNOWN_PENDING_LOOKUP`: the amount stays reserved (no second charge), the invoice is not marked paid, and only a provider status lookup resolves it. A provider-confirmed amount that differs from the request is never auto-confirmed.
* Refund: `REQUESTED -> APPROVED|REJECTED -> SETTLED`; approver differs from requester; cumulative refunds cannot exceed the payment (trigger).
* Shift: one open shift per cashier; cash payments need it; closing needs an independent closer, the counted cash, and a reason when the variance is non-zero. Expected cash = opening float + confirmed cash receipts - settled cash refunds. Each drawer holds one ISO 4217 currency: cash receipts and cash refunds need the acting cashier's own open drawer in the same currency, else `shift_currency_mismatch` (409) or `open_shift_required` (409); no conversion. `V150` enforces the same rule in the database.
* Every state change writes `m19_audit_events` and (when it is an integration event) `m19_outbox` in the same transaction.

## Ships EMPTY (fail closed until the facility configures and independently approves them in Setup)
Currencies, chart of accounts, posting-account roles (`PATIENT_RECEIVABLE`, `PAYER_RECEIVABLE`, `PAYER_SETTLEMENT_CLEARING`, `TAX_PAYABLE`), tax rates, charge codes, tariff prices, tender types. Configuration is `DRAFT -> ACTIVE` by a different actor (`m19:config` maker, `m19:config_approve` checker); ACTIVE rows are frozen and only retire. No payment provider is bundled: gateway tenders return `gateway_not_configured` before any row is written.

## Deliberately NOT built
Real payment-provider adapter and sandbox acceptance (external); provider-side refunds; refund approval thresholds, cash-handling policy, rounding/currency policy and variance ledger posting (finance policy, not invented); printable invoice/receipt generators P10/P11 and DOC-M19-03..09 (print templates belong to M31); claims (M20); patient portal bills M18-S08 (consumes the interface below).

## Published ledger interface for M20
`org.medicuria.operations.billing.BillingLedgerPort` (Java, in-process) and the same operations over HTTP under `/api/v1/operations/M19/billing/ledger/**`.

| Operation | Java | HTTP | Grant |
|---|---|---|---|
| Read an invoice (status, totals, paid, payer shares, patient due, dispute flag, version) | `invoice(actor, invoiceId)` | `GET /ledger/invoices/{id}` | `m19:read` |
| Invoices of a billing account | `invoicesForAccount(actor, accountId)` | `GET /ledger/accounts/{id}/invoices` | `m19:read` |
| Payer allocations of an invoice | `allocationsForInvoice(actor, invoiceId)` | `GET /ledger/invoices/{id}/allocations` | `m19:read` |
| Allocate the payer share of an ISSUED invoice | `allocatePayerShare(cmd, invoiceId, payerRef, claimRef, amountMinor, businessKey)` | `POST /ledger/invoices/{id}/allocations` | `m19:payer` |
| Record payer settlement | `settlePayerShare(cmd, allocationId, settlementRef)` | `POST /ledger/allocations/{id}/settle` | `m19:payer` |
| Release an allocation (denied / withdrawn claim) | `releasePayerShare(cmd, allocationId, reason)` | `POST /ledger/allocations/{id}/release` | `m19:payer` |

Rules M20 can rely on: amounts are minor units of the invoice currency (no conversion); `cmd` = actor + idempotency key (same key and arguments return the first result, same key with different arguments is `idempotency_collision`); `businessKey` is M20's stable id (claim line), a repeat returns the original allocation; allocations plus patient payments never exceed the invoice total (`allocation_exceeds_balance`); allocation posts `Dr PAYER_RECEIVABLE / Cr PATIENT_RECEIVABLE`, settlement `Dr PAYER_SETTLEMENT_CLEARING / Cr PAYER_RECEIVABLE`, release the reverse of allocation, each in the same transaction as the state change; the invoice becomes `SETTLED` when `paid + payerSettled = total`. `payerRef` / `claimRef` are opaque M20 identifiers; M19 knows no payer or claim rule.

Outbox events (table `m19_outbox`, `published_at` stamped by a relay, which is not part of M19): `m19.charge.posted`, `m19.charge.reversed`, `m19.invoice.issued` (payload: invoiceNumber, accountId, patientRef, encounterRef, currency, totalMinor), `m19.invoice.settled`, `m19.invoice.reopened`, `m19.invoice.cancelled`, `m19.payment.confirmed`, `m19.payment.failed`, `m19.refund.requested|approved|rejected|settled`, `m19.dispute.raised|resolved`, `m19.payer_allocation.allocated|settled|released`, `m19.shift.closed`.

Grants introduced: `m19:read config config_approve capture discount_approve post reverse_charge invoice issue cancel_invoice dispute dispute_resolve cashier refund_request refund_approve shift_approve payer`.

## Verification (this machine)
PostgreSQL 16.2, not 18.6; CI pending. See the PR for exact counts.

## 2026-12-02: cash refunds and drawer currency
Fault: `settleRefund` checked only that the cashier had an open shift, so an XTS refund could be booked on, and subtracted from, an XAF drawer. Receipts already compared currencies but answered with the misleading `open_shift_required`. Both now use one check. The drawer row is locked `FOR SHARE`, so a refund or receipt cannot enter a drawer while it is being closed. Non-cash refunds still need no drawer.

`V150__m19_cash_drawer_currency.sql` refuses, for the runtime role too, cash against a missing, closed, other cashier's or other-currency drawer. It does not rewrite existing rows. Close-out and DOC-M19-03 count only refunds in the drawer's currency. A shift already closed with a mismatched refund keeps its stored figures (closed shifts are immutable); find such rows for finance review with:

    SELECT r.refund_id,r.currency,s.shift_id,s.currency,s.status FROM medicuria_operations.m19_refunds r JOIN medicuria_operations.m19_shifts s USING(cell_id,facility_id,shift_id) WHERE r.currency<>s.currency;

Basis: ISO 4217 currency codes; per-currency cash count and segregation of duties are general internal-control practice (COSO). The finance owner must confirm them as site policy.

Author-run verification at `31244de3934af403fade9b96e3afc1373941d03a` on PostgreSQL 18.6: 385 tests, 0 failures, 0 errors, 0 skipped, including BillingPgTest 21 and 33 other billing tests; without the fix 5 of the 20 tests then in BillingPgTest failed. Status stays unverified; Issue #71 review is still required.
