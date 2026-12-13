# Billing and cashier

**State:** Gated by Issue #71; switched on by the owner on 11 December. Checked against `main` 7a4c9c82a on 13 December 2026.

## Purpose

Captures charges, issues invoices, takes payments at the cash desk, handles refunds and reconciles the ledger.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Billing and insurance officer, Cashier, Finance manager.
- Users named in the source architecture: Cashier; billing officer; finance approver.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Billing account | `/workforce/billing/billing-account` | Patient, encounter, itemized charges, payer shares, balances and currency | Review draft invoice |
| Charge capture | `/workforce/billing/charge-capture` | Service, quantity, approved tariff, discount basis, encounter and source | Post charge |
| Invoice review and issue | `/workforce/billing/invoice-review-and-issue` | Line items, totals, tax configuration, payer allocation and approvals | Issue invoice |
| Cashier payment | `/workforce/billing/cashier-payment` | Invoice, amount, currency, tender, payment reference and received amount | Submit payment |
| Payment receipt | `/workforce/billing/payment-receipt` | Confirmed payment, allocated invoices, balance, receipt number and issuer | Print receipt |
| Refund and reversal | `/workforce/billing/refund-and-reversal` | Original transaction, amount, reason, approvals and settlement status | Submit authorized reversal |
| Cashier shift reconciliation | `/workforce/billing/cashier-shift-reconciliation` | Opening balance, tenders, receipts, counted cash, variance and approver | Close reconciled shift |
| Prices and billing setup | `/workforce/billing/prices-and-billing-setup` | currencies, charge codes, tariff prices, tax rates, payment types, print templates | Propose a change |

## Main workflows

- Life cycle: calculated → posted → invoiced → settled; refund/reversal/dispute branches; balanced ledger.
- Post charges, issue invoice, take payment and reconcile; refunds and reversals retain lineage and authorization.
- Routine patients pay before the consultation when the hospital's payment rule is on; emergency patients never wait.
- Payments and posted ledger entries are only ever added to; a correction is a reversal or credit note.
- Currency at Padre Pio Hospital is XAF with no decimals; the currency is a setting.
- Cross-module journey led from here: Patient payment.
- Printed output owned here: invoice; payment receipt.

## Settings

Registered today in `registers/facility-settings.json` and `registers/facility-settings.d/`:

| Setting key | Meaning | Default |
|---|---|---|
| `m19.currencies` | Billing currencies | none (entered at installation) |
| `m19.tariff-prices` | Tariffs and prices | none (entered at installation) |
| `m19.charge-codes` | Charge codes | none (entered at installation) |
| `m19.tax-rates` | Tax rates | none (entered at installation) |
| `m19.tender-types` | Payment methods | none (entered at installation) |
| `m19.ledger-accounts` | Ledger accounts | none (entered at installation) |
| `m19.system-accounts` | System accounts | none (entered at installation) |
| `m19.printTemplates` | Billing document identity and wording | none (entered at installation) |
| `statistics_payer_categories` | Statistics category of each third-party payer | `[]` |
| `statistics_ageing_days` | Upper limits, in days since issue, of the age bands of what is still owed | `[30, 60, 90]` |
| `cash_denominations` | Notes and coins counted at the cash desk, in the smallest currency unit | none (entered at installation) |
| `currency_display_names` | Name shown for each currency code on screens and printouts | `[]` |
| `charge_capture_overlap_minutes` | Minutes of earlier activity re-read by each charge capture run, so a service recorded late is still billed | `15` |
| `patient_name_refresh_minutes` | Minutes before a patient name shown on the cashier work lists is read again from registration | `15` |
| `consultation_fee_worklist_hours` | Hours of patient arrivals shown on the cashier's consultation fee list | `24` |
| `bed_day_census_hour` | Hour of the day (facility time, 0 = midnight) at which admitted patients are counted for the bed-day charge | `0` |
| `bed_day_minimum_one` | Charge one bed day for a stay that ends before the first census (1 = yes, 0 = no) | `1` |
| `emar_dose_billing` | Charge each medicine dose given on the ward (eMAR) (1 = yes, 0 = no: medicines are charged at pharmacy dispense) | `0` |
| `billable_ward_round_types` | Ward round types that are charged as a visit | `["PHYSICIAN_ROUND"]` |
| `m19.clearancePolicy.routineCheck` | Check payment clearance before a routine triage call | `true` |
| `m19.clearancePolicy.acceptInsurance` | Accept insurance cover as clearance | `true` |
| `m19.clearancePolicy.acceptCredit` | Accept approved credit as clearance | `true` |
| `m19.clearancePolicy.acceptExemption` | Accept an approved exemption as clearance | `true` |
| `m19.clearancePolicy.maxCoverageDays` | Longest validity of a cover decision (days) | `366` |
| `m19.clearancePolicy.creditCurrency` | Currency of the credit limit | none (entered at installation) |
| `m19.clearancePolicy.maxCreditMinor` | Credit limit per decision (minor units) | none (entered at installation) |

Blockers and two-person rules found in the code, with the proposed setting (full list in [04-configuration.md](../04-configuration.md)):

| Rule | Setting | Default | Today | Reason |
|---|---|---|---|---|
| An invoice issued by someone other than the drafter | `workflowRules.billing.invoice_second_person` | Off | hardcoded | The cashier issues directly. |
| A discount approved by someone other than the requester | `workflowRules.billing.discount_approval` | On | hardcoded | Financial control. |
| A refund approved by a second person | `workflowRules.billing.refund_approval` | On | hardcoded | Financial control. |
| A cash shift closed by a supervisor | `workflowRules.billing.shift_close_by_supervisor` | On | hardcoded | Single-cashier sites switch off; the variance is still recorded. |
| Credit, exemption or insurance cover decided by someone other than the requester | `workflowRules.billing.cover_approval` | On | hardcoded | Financial control. |
| A billing dispute resolved by someone other than the raiser | `workflowRules.billing.dispute_second_person` | Off | hardcoded | Shortest real path. |
| No payment without an open cash shift | `workflowRules.billing.payment_needs_open_shift` | On | hardcoded | Cash control. |
| Check payment clearance before a routine triage call | `m19.clearancePolicy.routineCheck` | On | already a setting | Approved routine-payment rule. |

Refuses until configured (installation must supply a value):

- Billing has nothing configured. The installation supplies: currency (XAF, 0 decimals at Padre Pio), tariffs, charge codes, payment methods entered at installation.

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Hazards this module helps control (architecture hazard register): Duplicate dose/dispense/payment.
- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Gated by Issue #71; switched on by the owner on 11 December. operations-core billing (about 5,000 lines), 24 migrations, route-list contract (102 operations without response schemas).
- Acceptance: 0 of 53 items in `registers/acceptance/modules/billing-and-cashier.json` are verified. Engineering accepted: no.
- Issue #71: gated. The owner switched it on on 11 December; the independent review is still outstanding. It runs only with the enable flag and a real authorisation reference (see Traceability).

## Known gaps

- Payment clearance is polled every 5 seconds; the plan moves it to an event.
- Billing reads about 14 clinical tables directly from another database; the plan replaces this with billable-service events.
- Invoice credit note: the screen calls a server route that is missing (built on an unmerged branch).
- Manual (non-cash) payment: the owner's screen and the unmerged server disagree on what is sent (see Open decisions).
- Financial statements print is refused on main (fixed on the unmerged branch); VAT accounts are assumed in the 445 range, a value that must become a setting.

## Open decisions for the owner

- Manual payment: build the server to the owner's walk-in screen (charge, invoice and payment in one, cash allowed), or approve the narrower version that pays an existing invoice?

## Traceability

| Item | Values |
|---|---|
| Module ID | M19 |
| File stem | billing-and-cashier |
| Issue #71 gate | `MEDICURIA_M19_ENABLED` and `MEDICURIA_M19_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | medicuria-operations-m19-billing-v1.json |
| Screens | M19-S01, M19-S02, M19-S03, M19-S04, M19-S05, M19-S06, M19-S07, M19-S08 |
| Requirement IDs (`registers/acceptance/specifications/billing-and-cashier.json`) | M19-SPEC-LIFECYCLE, M19-UX-PERSONAS, M19-UX-WORKFLOW, M19-S01-FIELDS, M19-S01-ACTION, M19-S02-FIELDS, M19-S02-ACTION, M19-S03-FIELDS, M19-S03-ACTION, M19-S04-FIELDS, M19-S04-ACTION, M19-S05-FIELDS, M19-S05-ACTION, M19-S06-FIELDS, M19-S06-ACTION, M19-S07-FIELDS, M19-S07-ACTION, M19-S08-FIELDS, M19-S08-ACTION, M19-FLOW-W07, M19-PRINT-P10, M19-PRINT-P11, M19-SAFETY-H03, M19-UX01, M19-UX02, M19-UX03, M19-UX04, M19-UX05, M19-UX06, M19-UX07, M19-UX08, M19-UX09, M19-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-W07, PLATFORM-P10, PLATFORM-P11 |
| Other acceptance items (`registers/acceptance/modules/billing-and-cashier.json`) | M19-LIFECYCLE, M19-GATE-FUNCTIONAL, M19-GATE-API, M19-GATE-DATABASE, M19-GATE-WEB, M19-GATE-NATIVE, M19-GATE-SECURITY, M19-GATE-RELIABILITY, M19-GATE-INTEGRATION, M19-GATE-REPORTS, M19-GATE-OPERATIONS, M19-GATE-CLINICAL |
