# Billing and cashier

**Stage: 3 Checked.** The cashier opens a shift, finds the patient's bill, takes the money, prints the receipt, pays back an approved refund, and counts and closes the shift.
**Next step to the following stage:** enter and approve the hospital's own billing setup, then let a cashier do one full day alone.
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** yes.

Step by step: [workflow page](../../workflows/14-cashier-billing-and-insurance.md). All modules: [module table](README.md).

## Done when

- [ ] A cashier opens the shift, finds a patient sent by reception, takes cash and prints the receipt, without help.
- [ ] After the payment, triage, the laboratory and the pharmacy see the patient as paid without a telephone call.
- [ ] A refund asked by the cashier is decided by another person, paid out of the drawer, and the bill is right afterwards.
- [ ] The cashier counts the drawer, writes the reason for a difference, closes the shift and prints the shift report. The total agrees with the receipts.
- [ ] The receipt, the invoice and the refund slip carry the hospital's name, the right amounts and no "not official" mark.
- [ ] A cashier who tries to approve their own refund or a price is refused.
- [ ] The cashier's pages and papers are right in French.
- [ ] The cashier pages on the staff phone can be read and used at phone width.

## What it is for

Captures charges, issues invoices, takes payments at the cash desk, handles refunds and keeps the ledger.

## Who uses it

- Cashiers, billing officers and the finance manager. The hospital director, the finance manager and the billing officer decide refunds, discounts, credit and exemptions.
- Jobs with its pages in their menu: Billing officer, Cashier, Finance manager, Hospital director, IT administrator, Insurance officer, Laboratory manager, Medical director, Medical records officer, Statistician.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- Charges are made from the work of the other modules. A medicine is charged once, when the prescription reaches the pharmacy.
- The cashier takes cash, mobile money, card or bank payment and gives a receipt. One transaction number belongs to one receipt.
- **One payment and one receipt for several bills.** The cashier list has one row per patient. The cashier opens the row, sees every open bill ticked with the total, unticks what is not paid now, and enters one amount and one way of paying (cash with the money given, or mobile money, card or bank with one transaction number). The service records it in one transaction: one payment per bill, so the laboratory, the pharmacy and imaging see their own bill paid as before, all under one group. A part payment fills the bills in the order shown and leaves the rest owed. One receipt prints: every bill with its lines, the total, the money given, the change and what is left on these bills. Its number is the first receipt number of the group; a reprint from any bill of the group is a copy of the same paper. A repeated request takes nothing twice. Refunds and cancellations stay per bill. A payment in two ways, or one that an operator's own system confirms, is still taken on one bill.
- **Outpatients pay before the service:** consultation, laboratory test, scan, medicine, planned operation, transfusion and planned trip. Admitted, emergency and urgent patients never wait. A newborn of an admitted mother does not wait either. A written reason can let a patient through; it is recorded.
- If billing does not answer, the service goes on and this is recorded.
- **The hospital director decides refunds, discounts, credit and exemptions.** The finance manager and the billing officer hold the same right. Nobody decides their own request, unless the hospital switches that rule off (settings below). The administrator can take the right away on Roles and permissions; a later release does not give it back.
- An insurer's share must be the agreed one (`insurer_share_follows_agreement`, on).
- A cash refund is paid from the open shift of the cashier who pays it. Money goes back the way it came.
- The cashier closes the day by payment way. A second person for the count is a setting (`shift_close_second_person`, off).
- Payments and ledger entries are only ever added to. A correction is a reversal or a credit note.
- A supplier bill can be refused with a reason; it is then never paid. Above the hospital's limit it needs two signatures (`two_signatures_above_minor`, the same setting as for purchases, off).
- The hospital picks the jobs that decide refunds and corrections, discounts, credit, and the check of transfers (`BY_RIGHT`: whoever holds the right, as before). The service and PostgreSQL (V1940) read it. Written, not checked.
- Who pays an approved supplier bill is picked among the jobs (`supplier_bill_payer`: cashier and finance manager). The payer is not the person who recorded, signed or approved the bill (`supplier_bill_payer_separate`, on). Cash leaves only the payer's own open shift, so a leader without a drawer pays by bank or mobile money; the pick gives nobody a drawer.
- Who carries cash to the bank or moves money between accounts is picked the same way (`cash_banking_by`: cashier and finance manager). The counted cash of a closed shift is banked once, by its cashier or by a person who approves shifts, and never more than was counted.
- A month of the books is locked by a picked job (`month_lock_by`: finance manager); another picked person confirms the lock (`month_lock_second_person`, on). A locked month is opened again only with a reason and a second person; no setting lifts that. What was posted and the statements already issued stay as they are.
- **Counter sale of the pharmacy.** A customer who is not a patient buys medicines at the pharmacy. The pharmacy sends the sale, and its bill waits at the cashier like any other: same price list as the prescriptions, same payment, receipt, refund, shift, daily totals and ledger. The lists and papers show the customer's name, or "Counter sale / Vente au comptoir". It is never a patient's debt, and no insurer, credit or deposit can be put on it. An unpaid sale is cancelled by a picked job (`counter_sale_cancel_by`: whoever sells at the counter); `counter_sale_cancel_second_person`, off, makes it a request that another person decides; once money was taken it is a refund, and from the approval of a refund nothing may be handed over on it. The pharmacy reads a whole page of sales in one question. Discounts on it are off (`counter_sale_discounts_allowed`). The hospital can refuse counter sales (`counter_sales_accepted`, on).
- A price change is decided by another person (`price_needs_second_person`, on). A refusal keeps its reason. An approved new price ends the old one on the same day, so no day is without a price.
- The ledger gives SYSCOHADA statements.
- What a patient paid in the hospital's former system (payments and deposits with lines, number, time, cashier, amount and discount) can be loaded once and is then read on the patient's record (Bills & payments) and on the account at the cashier (V1992). It needs the right that opens a bill, and each opening is recorded. It is history: it is in no account, total, debt or ledger. Written; the table and the loading were tried on a local database, the screens were not.
- The unpaid list, the patient debt list and the trial balance are each worked out in one pass over the open charges (V1993). The open Cashier desk asks every 4 seconds for a short mark of the bills (`worklists/unpaid/mark`) and reads the list again when it changed, and every 30 seconds in any case. Written, compared with the earlier queries on invented data, not yet checked on the demo.
- Printed here: invoice, payment receipt, refund slip, shift report, daily cashier report and the other billing papers. A receipt without an approved template prints and is marked "not official". Every other paper is refused until its template is approved.

## Before the first patient

Nothing is filled in on a new hospital. In this order, on **Prices and billing setup**. One person proposes and another approves; the approver needs the right to approve billing setup (hospital director, finance manager or IT administrator).

1. The currency.
2. The ledger accounts: at least cash, patients owing and income.
3. The system account "patients owing" (`PATIENT_RECEIVABLE`). For deposits also `PATIENT_DEPOSITS`; for taxed services also `TAX_PAYABLE` and the tax rate; for insurers also the payer accounts.
4. The ways to pay: at least cash, on the cash account.
5. The price-list items, their prices, and the link from each service (consultation, test, scan, medicine) to its item.
6. The paper templates: **Prepare the missing papers**, then **Second person: approve all**. The hospital name must be in the hospital profile first.

Steps 1, 2 and 3 and the tax rates always need two people. For the items, ways to pay, service links and papers, `billing_setup_needs_second_person` at 0 lets one person do both; for prices, `price_needs_second_person`.

Also needed: each cashier has working time in the roster, and the automatic charge capture is configured on the server (`MEDICURIA_M19_CAPTURE_*`).

## Screens

Main pages:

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

Other pages in the menus: Price list, Reports, Check a document, Approvals, Ledger, Expenses, Bank reconciliation.

## Settings

From the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `account_close_requires_deposits_settled` | Refuse to close a patient account while a deposit still holds money (1 = yes, 0 = no) | `1` | on a page |
| `automatic_charges_go_to_cashier` | Charges captured automatically at the approved price are on the cashier desk at once (1 = yes, 0 = no: a person posts them first) | `1` | on a page |
| `bank_charges_account` | Ledger account number that takes bank and mobile-money fees on a transfer | `631` | on a page |
| `bed_day_census_hour` | Hour of the day (facility time, 0 = midnight) at which admitted patients are counted for the bed-day charge | `0` | on a page |
| `bed_day_minimum_one` | Charge one bed day for a stay that ends before the first census (1 = yes, 0 = no) | `1` | on a page |
| `billable_ward_round_types` | Ward round types that are charged as a visit | `["PHYSICIAN_ROUND"]` | on a page |
| `billing.eventReceiverHosts` | Computers that may receive billing events (host names, comma separated) | empty | at installation |
| `cash_bank_account_prefixes` | Ledger account prefixes counted as cash and bank | `[{"code": "52", "en": "Banks", "fr": "Banques"}, {"code":...` | on a page |
| `cash_banking_by` | Jobs that may carry cash to the bank and move money between accounts (CASHIER, FINANCE_MANAGER, DIRECTOR, separated by commas) | `CASHIER,FINANCE_MANAGER` | on a page |
| `cash_denominations` | Notes and coins counted at the cash desk, in the smallest currency unit | none (the hospital enters it) | on a page |
| `cashier_collects_own_posted_charges` | A cashier may collect a bill holding a charge they posted themselves (1 = yes, 0 = no: another person collects it) | `1` | on a page |
| `cashier_collects_posted_charges` | The cashier collects posted charges at once, without waiting for billing to issue the invoice (1 = yes, 0 = no) | `1` | on a page |
| `charge_capture_idle_max_seconds` | Longest wait, in seconds, between charge capture runs when nothing new was recorded | `20` | on a page |
| `charge_capture_interval_seconds` | Seconds between charge capture runs while new services are being recorded | `10` | on a page |
| `charge_capture_overlap_minutes` | Minutes of earlier activity re-read by each charge capture run, so a service recorded late is still billed | `15` | on a page |
| `charge_capture_unpriced_retry_minutes` | Minutes before a service that could not be priced is tried again | `5` | on a page |
| `charge_reversal_needs_second_person` | Reversing a charge waits for a second person (1 = yes, 0 = no) | `0` | on a page |
| `claim_refused_part_written_off` | The part of a claim the insurer does not pay is written off with a credit note (1 = yes, 0 = no: the patient owes it) | `0` | on a page |
| `credit_decision_jobs` | Jobs that decide credit and exemptions | `BY_RIGHT` | on a page |
| `discount_decision_jobs` | Jobs that decide discounts | `BY_RIGHT` | on a page |
| `money_back_decision_jobs` | Jobs that decide refunds, cancelled invoices, corrections and supplier bills | `BY_RIGHT` | on a page |
| `month_lock_by` | Jobs that may lock a month of the books and ask to open it again (CASHIER, FINANCE_MANAGER, DIRECTOR, separated by commas) | `FINANCE_MANAGER` | on a page |
| `counter_sales_accepted` | The pharmacy may send counter sales, to customers who are not patients, to the cashier (1 = yes, 0 = no) | `1` | on a page |
| `counter_sale_discounts_allowed` | A discount may be given on a counter sale (1 = yes, 0 = no) | `0` | on a page |
| `counter_sale_cancel_second_person` | The cancellation of an unpaid counter sale is asked by one person and decided by another (1 = yes, 0 = no: one person cancels it) | `0` | on a page |
| `counter_sale_cancel_by` | Jobs that may cancel the unpaid bill of a counter sale (COUNTER_SALE, CASHIER, FINANCE_MANAGER, DIRECTOR, separated by commas) | `COUNTER_SALE` | on a page |
| `month_lock_second_person` | The lock of a month waits until another person confirms it (1 = yes, 0 = no: one person locks). Opening a month again always takes two people | `1` | on a page |
| `price_and_setup_decision_jobs` | Jobs that approve prices and the billing setup | `BY_RIGHT` | on a page |
| `services_accept_unverified_transfer` | The laboratory, imaging, the pharmacy and the procedures accept a transfer or mobile payment before a second person has checked it (1 = yes, 0 = no: they show "Not paid" until the check is done) | `1` | on a page |
| `shift_approval_jobs` | Jobs that close the shift of another cashier | `BY_RIGHT` | on a page |
| `supplier_bill_payer` | Jobs that may pay an approved supplier bill (CASHIER, FINANCE_MANAGER, DIRECTOR, separated by commas) | `CASHIER,FINANCE_MANAGER` | on a page |
| `supplier_bill_payer_separate` | A supplier bill is paid by another person than those who recorded, signed or approved it (1 = yes, 0 = no: the same person may) | `1` | on a page |
| `transaction_number_min_length` | Shortest transaction number accepted for a payment that is not cash | `6` | on a page |
| `consultation_accepts_unverified_transfer` | A transfer or mobile payment recorded by the cashier lets the patient go on to triage and the doctor before a second person has checked it (1 = yes, 0 = no) | `1` | on a page |
| `consultation_fee_charge_point` | Where the consultation fee is charged: at triage arrival or when reception confirms identity | `RECEPTION` | on a page |
| `consultation_fee_worklist_hours` | Hours of patient arrivals shown on the cashier's consultation fee list | `24` | on a page |
| `coverage_ask_limit_and_end_date` | Ask for a limit and an end date when credit or exemption is requested at the cashier desk (1 = yes, 0 = no) | `0` | on a page |
| `coverage_default_days` | Days a credit or exemption asked at the cashier desk stays valid when no end date is asked | `30` | on a page |
| `credit_note_needs_second_person` | A credit note waits for a second person (1 = yes, 0 = no) | `0` | on a page |
| `currency_display_names` | Name shown for each currency code on screens and printouts | `[{"code": "XAF", "en": "FCFA", "fr": "FCFA"}, {"code": "X...` | on a page |
| `director_account_second_person` | An entry of the director's own account waits for a second person's confirmation (1 = yes, 0 = no) | `0` | on a page |
| `director_announcement_audiences` | Audiences an announcement to staff can be sent to | `[{"code": "ALL_STAFF", "en": "All staff", "fr": "Tout le ...` | on a page |
| `director_fee_delivery` | Price-list charge code shown as the delivery fee | `[]` | on a page |
| `director_fee_general_consultation` | Price-list charge code shown as the general consultation fee | `[]` | on a page |
| `director_fee_specialist_consultation` | Price-list charge code shown as the specialist consultation fee | `[]` | on a page |
| `director_info_request_days` | Days the requester has to answer the director's request for more information | `3` | on a page |
| `discharge_accepts_unverified_transfer` | A transfer or mobile payment recorded by the cashier ends the wait at discharge before a second person has checked it (1 = yes, 0 = no) | `1` | on a page |
| `discharge_night_release` | At night the ward may let an unpaid patient leave, with a written reason; the debt stays owed (1 = yes, 0 = no) | `1` | on a page |
| `discharge_night_release_from_hour` | From this hour the ward may let an unpaid patient leave, with a written reason (facility time; the same hour in both settings = never) | `20` | on a page |
| `discharge_night_release_until_hour` | Until this hour the ward may let an unpaid patient leave, with a written reason (facility time) | `7` | on a page |
| `discharge_release_jobs` | Jobs that may let a patient who cannot pay leave | `["JOB_HOSPITAL_DIRECTOR", "JOB_FINANCE_MANAGER"]` | on a page |
| `discharge_waits_for_unpriced_services` | The bed of a patient who leaves waits while services of the stay have no price yet (1 = yes, 0 = no) | `1` | on a page |
| `discount_reasons` | Reasons offered for a discount | `["SOCIAL_CASE", "HOSPITAL_STAFF", "BILLING_ERROR", "OTHER"]` | on a page |
| `emar_dose_billing` | Charge each medicine dose given on the ward (eMAR) (1 = yes, 0 = no: medicines are charged at pharmacy dispense) | `0` | on a page |
| `expense_accrual_on_approve` | Recognise a supplier bill in the books when it is approved, not only when paid (1 = yes, 0 = no) | `1` | on a page |
| `expense_allow_custom_vat` | Allow a supplier bill to carry its own VAT (1 = yes, 0 = no) | `1` | on a page |
| `expense_cashier_can_list` | Supplier bills a cashier can see: all, only their own, or none | `ALL` | on a page |
| `expense_vat_rate_bp` | VAT rate of supplier bills, in hundredths of a percent (1925 = 19.25%) | `1925` | on a page |
| `finance_lists_night_releases` | Finance and billing see the list of patients who left unpaid at night (1 = yes, 0 = no) | `1` | on a page |
| `finance_manager_may_change_settings` | The finance manager may change the billing settings (Change settings) (1 = yes, 0 = no) | `1` | on a page |
| `finance_manager_may_create_bill` | The finance manager may record a supplier bill (New bill) (1 = yes, 0 = no) | `1` | on a page |
| `finance_manager_may_propose_price` | The finance manager may propose a new price-list or billing setup entry (Propose new) (1 = yes, 0 = no) | `1` | on a page |
| `finance_manager_may_reconcile` | The finance manager may start and close a bank reconciliation (1 = yes, 0 = no) | `1` | on a page |
| `insurance_checked_clears_queue` | A patient whose insurance card reception checked joins the queue without paying first (1 = yes, 0 = no) | `1` | on a page |
| `insurance_code_systems` | Code systems offered for an insurer's rule | `["ICD_10", "TARIFF", "NONE"]` | on a page |
| `insurance_not_connected_note` | The insurance pages say that the system is not connected to insurers (1 = yes, 0 = no) | `1` | on a page |
| `insurer_share_follows_agreement` | An insurer's share must be the one agreed with the insurer; another one needs a written reason and the right to approve credit (1 = yes, 0 = no) | `1` | on a page |
| `invoice_cancellation_needs_request` | Cancelling an invoice is a request that a second person decides (1 = yes, 0 = no) | `0` | on a page |
| `ledger_show_official_layout` | Ledger statements also show the official SYSCOHADA lines and the VAT position (1 = yes, 0 = no) | `1` | on a page |
| `m19.charge-codes` | Charge codes | none (the hospital enters it) | on a page |
| `m19.clearancePolicy.acceptCredit` | Accept approved credit as clearance | on | on a page |
| `m19.clearancePolicy.acceptExemption` | Accept an approved exemption as clearance | on | on a page |
| `m19.clearancePolicy.acceptInsurance` | Accept insurance cover as clearance | on | on a page |
| `m19.clearancePolicy.creditCurrency` | Currency of the credit limit | none (the hospital enters it) | on a page |
| `m19.clearancePolicy.maxCoverageDays` | Longest validity of a cover decision (days) | `366` | on a page |
| `m19.clearancePolicy.maxCreditMinor` | Credit limit per decision (minor units) | none (the hospital enters it) | on a page |
| `m19.clearancePolicy.routineCheck` | Check payment clearance before a routine triage call | on | on a page |
| `m19.currencies` | Billing currencies | none (the hospital enters it) | on a page |
| `m19.ledger-accounts` | Ledger accounts | none (the hospital enters it) | on a page |
| `m19.printTemplates` | Billing document identity and wording | none (the hospital enters it) | on a page |
| `m19.system-accounts` | System accounts | none (the hospital enters it) | on a page |
| `m19.tariff-prices` | Tariffs and prices | none (the hospital enters it) | on a page |
| `m19.tax-rates` | Tax rates | none (the hospital enters it) | on a page |
| `m19.tender-types` | Payment methods | none (the hospital enters it) | on a page |
| `medicine_charged_when_prepared` | When a medicine is on the bill (2 = when the prescription reaches the pharmacy, 1 = when the pharmacy has prepared it, 0 = when it is handed over) | `2` | on a page |
| `missing_consultation_fee_holds_patient` | A routine patient waits when the hospital has set no consultation fee (1 = yes, 0 = no: the patient goes on without paying) | `0` | on a page |
| `money_transfer_needs_second_person` | Moving money between accounts waits for a second person (1 = yes, 0 = no) | `0` | on a page |
| `patient_name_refresh_minutes` | Minutes before a patient name shown on the cashier work lists is read again from registration | `15` | on a page |
| `payer_share_needs_second_person` | A payer's share typed on the invoice waits for a second person (1 = yes, 0 = no) | `0` | on a page |
| `print_a5_documents` | Billing documents printed on A5 | `["DOC_M19_06", "DOC_M19_08", "DOC_M19_15", "DOC_M19_21", ...` | on a page |
| `print_receipt_paper_documents` | Billing documents printed on the 80 mm receipt roll | `["P11", "DOC_M19_05", "DOC_M19_10"]` | on a page |
| `procedures_wait_for_payment` | A planned procedure waits until the patient has paid (1 = yes, 0 = no) | `1` | on a page |
| `reconciliation_statement_at_start` | Ask for the statement balance when a reconciliation is started (1 = yes, 0 = when it is closed) | `0` | on a page |
| `reports_show_print_shortcuts` | Reports shows a button for every document that is printed from a record (1 = yes, 0 = no) | `0` | on a page |
| `shift_close_second_person` | Another person than the cashier counts and closes the shift (1 = yes, 0 = no: the cashier may close the own shift) | `0` | on a page |
| `shift_show_move_money` | Show Move money on My shift as well as in the ledger (1 = yes, 0 = no) | `0` | on a page |
| `specialty_sessions_wait_for_payment` | A clinic session (dialysis, dental, physiotherapy and other specialties) waits until the patient has paid (1 = yes, 0 = no) | `0` | on a page |
| `statistics_ageing_days` | Upper limits, in days since issue, of the age bands of what is still owed | `[30, 60, 90]` | on a page |
| `billing_setup_needs_second_person` | Price-list items, ways to pay, automatic services and paper wording are approved by another person than the one who proposed them (1 = yes, 0 = no) | `1` | on a page |
| `price_needs_second_person` | A new price is approved by another person than the one who proposed it (1 = yes, 0 = no) | `1` | on a page |
| `discount_needs_second_person` | A discount is decided by another person than the one who asked for it or recorded the charge (1 = yes, 0 = no) | `1` | on a page |
| `invoice_issue_needs_second_person` | An invoice is issued by another person than the one who drafted it (1 = yes, 0 = no) | `1` | on a page |
| `cashier_may_change_settings` | A cashier may change the billing settings (1 = yes, 0 = no) | `0` | on a page |
| `refund_needs_second_person` | A refund is decided by another person than the one who asked for it (1 = yes, 0 = no: the same person may) | `1` | on a page |
| `invoice_cancellation_needs_second_person` | The cancellation of an invoice is decided by another person than the one who asked for it (1 = yes, 0 = no: the same person may) | `1` | on a page |
| `transfer_check_jobs` | Jobs that check transfers and mobile payments | `BY_RIGHT` | on a page |
| `transfer_check_needs_second_person` | A payment that did not come in cash is checked by another person than the one who recorded it (1 = yes, 0 = no: the same person may) | `1` | on a page |
| `credit_exemption_needs_second_person` | Credit and exemptions are decided by another person than the one who asked for them (1 = yes, 0 = no: the same person may) | `1` | on a page |
| `dispute_needs_second_person` | A disputed invoice is answered by another person than the one who recorded the dispute (1 = yes, 0 = no: the same person may) | `1` | on a page |
| `supplier_bill_needs_second_person` | A supplier bill is approved or refused by another person than the one who recorded it (1 = yes, 0 = no: the same person may) | `1` | on a page |
| `supplier_ageing_days` | Ages of unpaid supplier bills, in days after the due date | `[30, 60]` | on a page |
| `statistics_payer_categories` | Statistics category of each third-party payer | `[]` | on a page |
| `stock_requests_menu` | Stock requests in the cashier, billing and finance menu | `HIDDEN` | on a page |
| `syscohada_balance_sheet_lines` | SYSCOHADA balance sheet lines and their account prefixes | `["AD", "AI", "AQ", "BA", "BB", "BH", "BI", "BJ", "BQ", "B...` | on a page |
| `syscohada_income_statement_lines` | SYSCOHADA income statement lines and their account prefixes | `["TA", "RA", "TB", "TC", "TD", "TG", "TF", "TH", "RC", "R...` | on a page |
| `tariff_basis_reference_required` | A new price list item asks for the approved tariff reference (1 = yes, 0 = no) | `0` | on a page |
| `transfusions_wait_for_payment` | Blood leaves the blood bank once the patient has paid (1 = yes, 0 = no) | `1` | on a page |
| `trips_wait_for_payment` | A planned ambulance trip leaves once the patient has paid (1 = yes, 0 = no) | `1` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: operations-core. Contracts: 3 files.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (65, in the database of operations-core, schema `medicuria_operations`): `m19_*`.
- Sends: own outbox with a relay (RelayService); no receiver is shipped.
- Receives: clinical and pharmacy work to charge, read by ChargeCaptureWorker; specialty sessions from M17; insurer shares from M20.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Reads services done in clinical-core, pharmacy, specialty clinics (M17), blood bank (M15) and mortuary (M27).
- Answers "is it paid?" to triage (M03), laboratory (M11), imaging (M12), pharmacy (M13), theatre (M14), blood bank (M15) and transport (M25).
- Insurers' shares go to insurance (M20).
- Leads this path across modules: patient payment.

## Not built or not proven

- Reports (2 January 2027, not opened in a browser): the account or the invoice of a printed paper is searched among all of them, no longer picked from the newest 100; the list “Not invoiced” says when only the first 200 are shown.
- Billing setup starts empty (see "Before the first patient"). The cashier desk warns when the currency or the way to pay is missing. A missing "patients owing" account is only said when the cashier takes the money.
- A patient whose consultation fee has no price goes on without paying (`missing_consultation_fee_holds_patient`, off).
- Written on 2 January 2027, not checked: a paid ticket that reception removes is on the cashier's list of cancelled services and its refund is asked for by itself, once, in the name of the person who removed it; the usual rules decide and pay it. A bill with an insurer's share, a deposit or an unchecked transfer stays on the list for a person. The refund figures of the reports are added up by the service over the whole chosen period (`GET refunds/totals`).
- Written on 2 January 2027, not yet run with a real database (`MoneySafetyPgTest`, migration V1970): a used deposit is taken off its bill by an added entry, and a bill that still holds one is not cancelled; cash refunds never pass what the drawer holds; an entry written by hand stands on its own day; a payment not confirmed yet counts when a credit note or an insurer's share is asked for; the takings of an open shift leave out money that never arrived. The ledger lists the bills cancelled before with a deposit on them, and the older entries that stand on another day. Nothing old is changed by itself.
- The accounts for recoverable VAT are read by their number (445) in the code. This is not a setting yet.
- No mobile-money or bank provider is connected: the cashier types the transaction number.
- One payment for several bills (`POST payments/bills`, migration V1860) is written, not checked: its tests with a real database pass (2 January 2027), and nobody has seen the form or the receipt in a browser. The order in which a part payment fills the bills is the order of the list; it is not a setting. A second person who checks a mobile money payment over three bills checks three payments with the same number. The shift report counts one receipt per bill, although the patient holds one paper.
- Who pays, who banks and the lock of a month (migration V1880, settings `supplier_bill_payer`, `supplier_bill_payer_separate`, `cash_banking_by`, `month_lock_by`, `month_lock_second_person`) are written, not checked: the tests with a real database pass (2 January 2027: `ExpensePgTest`, `LedgerReportPgTest`), and nobody has seen the pages in a browser. There is no chief cashier job, so the picks offer cashier, finance manager and director. The billing officer holds the cashier's right and counts as a cashier for these picks. The database cannot tell a job, so the pick itself is checked by the service only; once-per-shift, the counted amount, the payer rule and the two people of a month are also checked by the database. After V1880 the earlier service can no longer lock a month.
- The bill of a pharmacy counter sale (`counter-sales`, migration V1900) is written, not checked: its tests (`CounterSalePgTest`) have not run yet and nobody has seen it in a browser. Whole units only. The database cannot tell a job, so who may cancel is checked by the service only.
- Also written, not checked (same day): the price list item with its French name and the change of an item's name, category and unit by two people (V1890, `PriceListPgTest`); `verify` and the claims list read in parts; the reports tab "By cashier" and the tables with Print and CSV under "By service" and "By way of paying"; the finance manager's menu in four groups (Finance, Billing, Insurance, Books); Approvals in the billing officer's menu (rights unchanged); Expenses in the menu of a cashier or billing officer only while their job is picked to pay.
- Most operations in the contract do not describe their answer.
- Automatic tests use fictional data; they are not hospital approval.

## For developers

| Item | Values |
|---|---|
| Module code | M19 |
| Switch | On. Off only with `MEDICURIA_M19_ENABLED=false` |
| Contracts (`contracts/openapi/`) | `medicuria-operations-m19-batch-cost-v1.yaml`, `medicuria-operations-m19-billing-v1.json`, `medicuria-operations-m19-pharmacy-cover-v1.yaml` |

- 28 December 2026 (written, not checked): each row of the cashier desk has a filled "Take payment" button that opens the patient's bills.
