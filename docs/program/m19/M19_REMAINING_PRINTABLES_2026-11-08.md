# M19 remaining printables DOC-M19-03, -04, -05, -06, -08, -09 (2026-11-08)

**Built at the product owner's direction. Source for this module was unknown (Issue #71). DO NOT MERGE until the independent Issue #71 reviewer has authorized it. Not claimed complete.** Stacks on PR #309 (`work/claude3-m19-print-relay-2026-11-08`).

Same mechanism as P10/P11/DOC-M19-07 (`BillingPrintService`, `PrintApi`): maker-checker template per document code and language that ships EMPTY (fail closed `422 print_template_not_configured:<code>:<locale>`), immutable digest-stamped copies in `m19_print_documents`, DUPLICATE marking on later copies, audit per generation, `Idempotency-Key` replay, EN/FR structural labels only. Grant for generation: `m19:print`. The template text (issuer identity, tax id, series label, footer, legal notice) is configuration; no legal, tax or numbering wording is in code. Patient identity is the opaque `patientRef`; people are shown only as actor references.

| Code | Document | Endpoint (under `/api/v1/operations/M19/billing/print`) | Source and rule | Copy identity |
|---|---|---|---|---|
| DOC-M19-03 | Cashier shift reconciliation | `POST /shifts/{shiftId}` | CLOSED shift only (`shift_not_closed`). Prints the stored opening float, expected, counted, variance and reason, confirmed payments grouped by tender, settled refund count and sum. Nothing is recomputed. | shift |
| DOC-M19-04 | Service charge request | `POST /charge-requests` body `{accountId,locale}` | Charges of the account in CALCULATED or POSTED (none: `no_open_charges`). Lists code, quantity, price, discount, tax, source kind/ref. | the exact set of charge ids (a changed set is a new original) |
| DOC-M19-05 | Advance payment acknowledgment | `POST /advance-acknowledgments/{paymentId}` | CONFIRMED payment whose receipt leaves a balance (`payment_not_advance` otherwise; `payment_not_printable` if unconfirmed). **M19 has no deposit ledger** (every payment applies to an ISSUED invoice), so a true pre-invoice advance is not representable; this prints the acknowledgment of a part-payment. Facility finance must confirm whether that is the intended meaning. | payment |
| DOC-M19-06 | Refund and credit note | `POST /credit-notes/{refundId}` | SETTLED refund only (`refund_not_printable`). Shows requester, approver, settler references, reason, settlement reference. No credit-note number series is invented; the copy is identified by document id and digest. | refund |
| DOC-M19-08 | Cash payment authorization | `POST /cash-authorizations/{refundId}` | Refund already independently APPROVED or SETTLED, and original tender of kind CASH (`refund_not_cash`). M19 has no separate cash-authorization object; the maker-checker approval of a refund pay-out is the authorization. Facility finance must confirm. | refund |
| DOC-M19-09 | Daily cashier report | `POST /daily-reports` body `{from,until,locale}` | Caller states `[from, until)` (no business-day or time-zone rule assumed; `invalid_period`). Sums of stored amounts per currency: confirmed payments by tender, settled refunds, issued invoices, net collected = paid - refunded, shifts opened in the period (max 500, truncation flagged). | the exact period (same period again = DUPLICATE) |

## Migrations (V127-V129, additive)
* `V127` widens the closed document-code and source-type vocabularies (templates and documents) and the code/source pairing constraint.
* `V128` supporting indexes for the report queries; no data change.
* `V129` insert-time trigger: a stored copy's `content_digest` must equal the SHA-256 (lowercase hex) of its UTF-8 `body_html`, for every printable.
No new tables: the module has 30 `m19_*` tables (the earlier "24" counted V120-V123 only).

## Not built / external
Facility legal and tax wording and layout approval for every printable; thermal-printer media profile for DOC-M19-05 (catalog `THERMAL_PRINTER_PROFILE_REQUIRED`: the output is HTML only); catalog translation review (`pending-full-review`); retention policy; signature verification (signatures remain UNVERIFIED, only actor references are printed); browser screens and proxy allow-list for printing (routes stay service/API only, the shared proxy is not edited); a deposit/advance ledger and a standalone cash-authorization workflow (financial-model decisions for the facility finance owner).

## Verification
PostgreSQL 16.2, not 18.6; CI pending. Database `r5_m19`. Exact counts are in the PR.

## Hospital settings and time zone (3 December 2026)

Finance print labels name no currency. The blank specimen shows the currency of the M29 profile, or an empty line. An issued receipt or invoice prints the currency of its own record.

Evidence: Tests of 3 December 2026 on PostgreSQL 18.6: nutrition-core 77, analytics-core 46, hr-payroll-core 60, clinical-content-core 36, cell-lifecycle-core 88, operations-core 470, all passed; web type check passed; 185 of 187 web test files passed (identity_pg_tls_runtime needs a TLS database, m05_note_rendering_security fails on Windows path separators). Author-run, synthetic data, not independently reviewed. Rendered browser check and Helm render not run. New French text is unreviewed.
