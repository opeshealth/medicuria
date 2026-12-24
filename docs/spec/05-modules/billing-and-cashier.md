# Billing and cashier

**State:** Built, gated by Issue #71; not accepted. Checked against the code on 23 December 2026. Prices are entered by the hospital. How the work goes, step by step: [workflow page](../../workflows/14-cashier-billing-and-insurance.md). All modules: [module table](README.md).

## Purpose

Captures charges, issues invoices, takes payments at the cash desk, handles refunds and reconciles the ledger.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Billing officer, Cashier, Finance manager.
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

Made from the settings register on 23 December 2026 (83 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `account_close_requires_deposits_settled` | Refuse to close a patient account while a deposit still holds money (1 = yes, 0 = no) | `1` | Yes |
| `automatic_charges_go_to_cashier` | Charges captured automatically at the approved price are on the cashier desk at once (1 = yes, 0 = no: a person posts them first) | `1` | Yes |
| `bank_charges_account` | Ledger account number that takes bank and mobile-money fees on a transfer | `631` | Yes |
| `bed_day_census_hour` | Hour of the day (facility time, 0 = midnight) at which admitted patients are counted for the bed-day charge | `0` | Yes |
| `bed_day_minimum_one` | Charge one bed day for a stay that ends before the first census (1 = yes, 0 = no) | `1` | Yes |
| `billable_ward_round_types` | Ward round types that are charged as a visit | `["PHYSICIAN_ROUND"]` | Yes |
| `billing.eventReceiverHosts` | Computers that may receive billing events (host names, comma separated) | empty | No |
| `cash_bank_account_prefixes` | Ledger account prefixes counted as cash and bank | `[{"code": "52", "en": "Banks", "fr": "Banques"}, {"code":...` | Yes |
| `cash_denominations` | Notes and coins counted at the cash desk, in the smallest currency unit | none (entered by the hospital) | Yes |
| `cashier_collects_own_posted_charges` | A cashier may collect a bill holding a charge they posted themselves (1 = yes, 0 = no: another person collects it) | `1` | Yes |
| `cashier_collects_posted_charges` | The cashier collects posted charges at once, without waiting for billing to issue the invoice (1 = yes, 0 = no) | `1` | Yes |
| `charge_capture_idle_max_seconds` | Longest wait, in seconds, between charge capture runs when nothing new was recorded | `60` | Yes |
| `charge_capture_interval_seconds` | Seconds between charge capture runs while new services are being recorded | `10` | Yes |
| `charge_capture_overlap_minutes` | Minutes of earlier activity re-read by each charge capture run, so a service recorded late is still billed | `15` | Yes |
| `charge_capture_unpriced_retry_minutes` | Minutes before a service that could not be priced is tried again | `5` | Yes |
| `charge_reversal_needs_second_person` | Reversing a charge waits for a second person (1 = yes, 0 = no) | `0` | Yes |
| `claim_refused_part_written_off` | The part of a claim the insurer does not pay is written off with a credit note (1 = yes, 0 = no: the patient owes it) | `0` | Yes |
| `consultation_fee_charge_point` | Where the consultation fee is charged: at triage arrival or when reception confirms identity | `TRIAGE` | Yes |
| `consultation_fee_worklist_hours` | Hours of patient arrivals shown on the cashier's consultation fee list | `24` | Yes |
| `coverage_ask_limit_and_end_date` | Ask for a limit and an end date when credit or exemption is requested at the cashier desk (1 = yes, 0 = no) | `0` | Yes |
| `coverage_default_days` | Days a credit or exemption asked at the cashier desk stays valid when no end date is asked | `30` | Yes |
| `credit_note_needs_second_person` | A credit note waits for a second person (1 = yes, 0 = no) | `0` | Yes |
| `currency_display_names` | Name shown for each currency code on screens and printouts | `[{"code": "XAF", "en": "FCFA", "fr": "FCFA"}, {"code": "X...` | Yes |
| `director_account_second_person` | An entry of the director's own account waits for a second person's confirmation (1 = yes, 0 = no) | `0` | Yes |
| `director_announcement_audiences` | Audiences an announcement to staff can be sent to | `[{"code": "ALL_STAFF", "en": "All staff", "fr": "Tout le ...` | Yes |
| `director_fee_delivery` | Price-list charge code shown as the delivery fee | `[]` | Yes |
| `director_fee_general_consultation` | Price-list charge code shown as the general consultation fee | `[]` | Yes |
| `director_fee_specialist_consultation` | Price-list charge code shown as the specialist consultation fee | `[]` | Yes |
| `director_info_request_days` | Days the requester has to answer the director's request for more information | `3` | Yes |
| `discharge_accepts_unverified_transfer` | A transfer or mobile payment recorded by the cashier ends the wait at discharge before a second person has checked it (1 = yes, 0 = no) | `1` | Yes |
| `discharge_night_release` | At night the ward may let an unpaid patient leave, with a written reason; the debt stays owed (1 = yes, 0 = no) | `1` | Yes |
| `discharge_night_release_from_hour` | From this hour the ward may let an unpaid patient leave, with a written reason (facility time; the same hour in both settings = never) | `20` | Yes |
| `discharge_night_release_until_hour` | Until this hour the ward may let an unpaid patient leave, with a written reason (facility time) | `7` | Yes |
| `discharge_release_jobs` | Jobs that may let a patient who cannot pay leave | `["JOB_HOSPITAL_DIRECTOR", "JOB_FINANCE_MANAGER"]` | Yes |
| `discharge_waits_for_unpriced_services` | The bed of a patient who leaves waits while services of the stay have no price yet (1 = yes, 0 = no) | `1` | Yes |
| `discount_reasons` | Reasons offered for a discount | `["SOCIAL_CASE", "HOSPITAL_STAFF", "BILLING_ERROR", "OTHER"]` | Yes |
| `emar_dose_billing` | Charge each medicine dose given on the ward (eMAR) (1 = yes, 0 = no: medicines are charged at pharmacy dispense) | `0` | Yes |
| `expense_allow_custom_vat` | Allow a supplier bill to carry its own VAT (1 = yes, 0 = no) | `1` | Yes |
| `expense_cashier_can_list` | Supplier bills a cashier can see: all, only their own, or none | `ALL` | Yes |
| `expense_vat_rate_bp` | VAT rate of supplier bills, in hundredths of a percent (1925 = 19.25%) | `1925` | Yes |
| `finance_lists_night_releases` | Finance and billing see the list of patients who left unpaid at night (1 = yes, 0 = no) | `1` | Yes |
| `finance_manager_may_change_settings` | The finance manager may change the billing settings (Change settings) (1 = yes, 0 = no) | `1` | Yes |
| `finance_manager_may_create_bill` | The finance manager may record a supplier bill (New bill) (1 = yes, 0 = no) | `1` | Yes |
| `finance_manager_may_propose_price` | The finance manager may propose a new price-list or billing setup entry (Propose new) (1 = yes, 0 = no) | `1` | Yes |
| `finance_manager_may_reconcile` | The finance manager may start and close a bank reconciliation (1 = yes, 0 = no) | `1` | Yes |
| `insurance_checked_clears_queue` | A patient whose insurance card reception checked joins the queue without paying first (1 = yes, 0 = no) | `1` | Yes |
| `insurance_code_systems` | Code systems offered for an insurer's rule | `["ICD_10", "TARIFF", "NONE"]` | Yes |
| `insurance_not_connected_note` | The insurance pages say that the system is not connected to insurers (1 = yes, 0 = no) | `1` | Yes |
| `invoice_cancellation_needs_request` | Cancelling an invoice is a request that a second person decides (1 = yes, 0 = no) | `0` | Yes |
| `ledger_show_official_layout` | Ledger statements also show the official SYSCOHADA lines and the VAT position (1 = yes, 0 = no) | `1` | Yes |
| `m19.charge-codes` | Charge codes | none (entered by the hospital) | Yes |
| `m19.clearancePolicy.acceptCredit` | Accept approved credit as clearance | On | Yes |
| `m19.clearancePolicy.acceptExemption` | Accept an approved exemption as clearance | On | Yes |
| `m19.clearancePolicy.acceptInsurance` | Accept insurance cover as clearance | On | Yes |
| `m19.clearancePolicy.creditCurrency` | Currency of the credit limit | none (entered by the hospital) | Yes |
| `m19.clearancePolicy.maxCoverageDays` | Longest validity of a cover decision (days) | `366` | Yes |
| `m19.clearancePolicy.maxCreditMinor` | Credit limit per decision (minor units) | none (entered by the hospital) | Yes |
| `m19.clearancePolicy.routineCheck` | Check payment clearance before a routine triage call | On | Yes |
| `m19.currencies` | Billing currencies | none (entered by the hospital) | Yes |
| `m19.ledger-accounts` | Ledger accounts | none (entered by the hospital) | Yes |
| `m19.printTemplates` | Billing document identity and wording | none (entered by the hospital) | Yes |
| `m19.system-accounts` | System accounts | none (entered by the hospital) | Yes |
| `m19.tariff-prices` | Tariffs and prices | none (entered by the hospital) | Yes |
| `m19.tax-rates` | Tax rates | none (entered by the hospital) | Yes |
| `m19.tender-types` | Payment methods | none (entered by the hospital) | Yes |
| `medicine_charged_when_prepared` | When a medicine is on the bill (2 = when the prescription reaches the pharmacy, 1 = when the pharmacy has prepared it, 0 = when it is handed over) | `2` | Yes |
| `missing_consultation_fee_holds_patient` | A routine patient waits when the hospital has set no consultation fee (1 = yes, 0 = no: the patient goes on without paying) | `0` | Yes |
| `money_transfer_needs_second_person` | Moving money between accounts waits for a second person (1 = yes, 0 = no) | `0` | Yes |
| `patient_name_refresh_minutes` | Minutes before a patient name shown on the cashier work lists is read again from registration | `15` | Yes |
| `payer_share_needs_second_person` | A payer's share typed on the invoice waits for a second person (1 = yes, 0 = no) | `0` | Yes |
| `print_a5_documents` | Billing documents printed on A5 | `["DOC_M19_06", "DOC_M19_08", "DOC_M19_15", "DOC_M19_21", ...` | Yes |
| `print_receipt_paper_documents` | Billing documents printed on the 80 mm receipt roll | `["P11", "DOC_M19_05", "DOC_M19_10"]` | Yes |
| `procedures_wait_for_payment` | A planned procedure waits until the patient has paid (1 = yes, 0 = no) | `1` | Yes |
| `reconciliation_statement_at_start` | Ask for the statement balance when a reconciliation is started (1 = yes, 0 = when it is closed) | `0` | Yes |
| `reports_show_print_shortcuts` | Reports shows a button for every document that is printed from a record (1 = yes, 0 = no) | `0` | Yes |
| `shift_close_second_person` | Another person than the cashier counts and closes the shift (1 = yes, 0 = no: the cashier may close the own shift) | `0` | Yes |
| `shift_show_move_money` | Show Move money on My shift as well as in the ledger (1 = yes, 0 = no) | `0` | Yes |
| `statistics_ageing_days` | Upper limits, in days since issue, of the age bands of what is still owed | `[30, 60, 90]` | Yes |
| `statistics_payer_categories` | Statistics category of each third-party payer | `[]` | Yes |
| `stock_requests_menu` | Stock requests in the cashier, billing and finance menu | `HIDDEN` | Yes |
| `syscohada_balance_sheet_lines` | SYSCOHADA balance sheet lines and their account prefixes | `["AD", "AI", "AQ", "BA", "BB", "BH", "BI", "BJ", "BQ", "B...` | Yes |
| `syscohada_income_statement_lines` | SYSCOHADA income statement lines and their account prefixes | `["TA", "RA", "TB", "TC", "TD", "TG", "TF", "TH", "RC", "R...` | Yes |
| `tariff_basis_reference_required` | A new price list item asks for the approved tariff reference (1 = yes, 0 = no) | `0` | Yes |
| `transfusions_wait_for_payment` | Blood leaves the blood bank once the patient has paid (1 = yes, 0 = no) | `1` | Yes |
| `trips_wait_for_payment` | A planned ambulance trip leaves once the patient has paid (1 = yes, 0 = no) | `1` | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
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

- Service: operations-core. Contract: 3 files, 178 operations, 20 with a described answer.
- Acceptance: 0 of 53 items in `registers/acceptance/modules/billing-and-cashier.json` are verified. Engineering accepted: no.
- Issue #71: gated. The module answers only when its two installation values are set. The independent review is still outstanding. See [quality and release](../06-quality-and-release.md), section 5.

## Known gaps (noted on 13 December, not all checked again)

- Payment clearance is polled every 5 seconds; the plan moves it to an event.
- Billing reads about 14 clinical tables directly from another database; the plan replaces this with billable-service events.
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
| Contracts (`contracts/openapi/`) | `medicuria-operations-m19-batch-cost-v1.yaml`, `medicuria-operations-m19-billing-v1.json`, `medicuria-operations-m19-pharmacy-cover-v1.yaml` |
| Screens | M19-S01, M19-S02, M19-S03, M19-S04, M19-S05, M19-S06, M19-S07, M19-S08 |
| Requirement IDs (`registers/acceptance/specifications/billing-and-cashier.json`) | M19-SPEC-LIFECYCLE, M19-UX-PERSONAS, M19-UX-WORKFLOW, M19-S01-FIELDS, M19-S01-ACTION, M19-S02-FIELDS, M19-S02-ACTION, M19-S03-FIELDS, M19-S03-ACTION, M19-S04-FIELDS, M19-S04-ACTION, M19-S05-FIELDS, M19-S05-ACTION, M19-S06-FIELDS, M19-S06-ACTION, M19-S07-FIELDS, M19-S07-ACTION, M19-S08-FIELDS, M19-S08-ACTION, M19-FLOW-W07, M19-PRINT-P10, M19-PRINT-P11, M19-SAFETY-H03, M19-UX01, M19-UX02, M19-UX03, M19-UX04, M19-UX05, M19-UX06, M19-UX07, M19-UX08, M19-UX09, M19-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-W07, PLATFORM-P10, PLATFORM-P11 |
| Other acceptance items (`registers/acceptance/modules/billing-and-cashier.json`) | M19-LIFECYCLE, M19-GATE-FUNCTIONAL, M19-GATE-API, M19-GATE-DATABASE, M19-GATE-WEB, M19-GATE-NATIVE, M19-GATE-SECURITY, M19-GATE-RELIABILITY, M19-GATE-INTEGRATION, M19-GATE-REPORTS, M19-GATE-OPERATIONS, M19-GATE-CLINICAL |
