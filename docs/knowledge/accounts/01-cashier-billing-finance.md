# Cashier, billing and finance: how the work flows

**Source:** the working rules inside the approved drawing `docs/drawings/1-cashier-billing-finance.html` (lines 2908 to 3532), its integrator pack, the comparison list, and the code in the working folder, read on 20 December 2026. **Status:** the drawing decides; the last sections say what is built, different or missing. Read, not tested. The nurse and cashier code was still being edited that day, so part of what is described here is not merged yet.

## Who and why

One drawing, three jobs. Nobody approves their own request, price, invoice or bill.

| Job | The work | Cannot |
|---|---|---|
| Cashier | Take money, give receipts, ask for refunds and discounts, hand over the drawer | Post charges, make an interim bill, set prices, decide requests, count own drawer, confirm mobile money |
| Billing officer | Accounts, charges, invoices, cover, permissions, claims | Decide requests, approve prices or insurers, close a shift, confirm an adjudication |
| Finance manager | Decide requests, close shifts, prices, claims, books, supplier bills, bank, billing setup | Open or hand over a drawer, take a payment or a deposit, ask for a refund, pay a refund back |

"My work" opens each job: next to pay, own shift and alerts (cashier); charges to post, drafts and claims (billing officer); decisions and closing the day (finance manager).

## The main flow: from service to receipt

| Step | Who acts | What happens | Next state | Handed to |
|---|---|---|---|---|
| 1. Charge | The department, or billing by Add a charge | The service goes on the patient's account at the price list price | Captured | Billing officer |
| 2. Post | Billing officer | Confirms "The service was given" | Posted | Cashier desk (drawn) |
| 3. Wait to pay | Patient | Listed with ward or clinic, bill by category and balance. Emergencies first | Balance owed | Cashier |
| 4. Open the drawer | Cashier | Start amount entered. One shift per cashier | Shift Open | |
| 5. Take payment | Cashier | Everything or one category, full or part. Cash, mobile money, card, bank transfer, or two ways | Paid, or part paid | Patient: receipt |
| 6. Check the money | Finance manager | A payment that is not cash is checked on the statement | Checked | |
| 7. Close the bill | System | When nothing is owed, the invoice of the account is Paid | Paid | Triage queue, ward |

**Rules from the drawing**
- No money without an open shift, and none after the drawer is handed over.
- The amount cannot be more than the balance, or more than what is owed for the chosen category.
- Cash received must cover the amount and the change is shown. With two ways, the cash part must be less than the amount.
- A transaction number needs at least 6 characters and is accepted once: "That transaction number was already used".
- Emergency care does not wait for payment. Receipts are never edited or deleted.

**In the code, an invoice stands between steps 2 and 3.** The desk lists only issued invoices. A posted charge must be put on a draft by billing and issued by another person before the cashier sees it. See the broken hand-offs.

## Cashier flows

- **Take a deposit.** Amount and way to pay; a transaction number unless it is cash. A deposit receipt is printed and the balance goes down by the deposit. Built: the deposit is kept and shown, but it must be applied to a bill before the balance goes down.
- **Direct payment (no invoice).** Patient, common charge, category, description, currency, amount, way to pay, cash received, reference. The drawing marks it not built. It is built: the money is recorded as an advance on the patient's account.
- **Check a payment.** Looks for a transaction number in the receipts already recorded: already used on a receipt, or not used.
- **Discharge clearance.** Every admitted patient with what is not yet billed, what is billed and due, and the total. "Bill and settle" opens the payment. A settled patient shows Paid.

**Discount, credit and exemption**

| From | Action | To |
|---|---|---|
| Balance owed | Ask for a discount (no larger than the balance), credit (pay later) or exemption (not to pay), with the reason and what supports it | Waiting |
| Waiting | Another person approves | Approved. A discount or exemption lowers the balance; credit marks the account Credit |
| Waiting | Another person refuses, with a reason | Refused |

**Refund**

| From | Action | To |
|---|---|---|
| Paid | Ask for a refund: amount no more than the payment, and why | Refund requested |
| Refund requested | Another person approves, or refuses with a reason | Refund approved, or Paid again |
| Refund approved | Cashier pays back: way and slip number. Cash needs an open drawer | Refunded |

**Shift**

| From | Action | To |
|---|---|---|
| none | Open: currency and start amount | Open |
| Open | Cashier hands over the drawer for counting | Counted |
| Counted | Another person counts notes and coins. A difference needs a reason | Closed |
| Open | A supervisor may count and close without a hand-over | Closed |

Expected in the drawer is the start amount plus cash taken, less cash refunds. The drawing books a surplus or shortage and moves the rest to the safe.

**Check a document.** By number, QR picture or code. The answer is Genuine receipt, Genuine invoice or Not found ("Do not accept"), with patient, amount and state. The same check is public at `/verify`.

## Billing officer flows

**Patient account**
- Open an account: patient, kind (outpatient, inpatient, emergency), visit, triage reference, currency.
- Add a charge: item from the price list, quantity, source and its reference, notes.
- Charge ward days: one day for every admitted patient, never twice for one day. One patient can also get +1 bed day.
- Interim bill: posted charges not yet invoiced go on a draft, one draft for an account at a time.
- Credit or exemption: account, type, limit, basis, valid until. Verify funds: account, evidence reference, triage case.
- Close: refused while something is owed or a charge is still captured.

**Charge:** Captured, then Posted or Reversed. A captured charge can get a discount request; it cannot be posted while that request waits. After an invoice is issued a charge is not reversed: a credit note is raised. A service without an approved price is listed as Could not be priced and is not charged.

**Invoice**

| From | Action | To |
|---|---|---|
| Draft | Issue, by someone who did not draft it | Issued |
| Issued | Record a dispute, with the reason | Disputed |
| Disputed | Resolve, by someone who did not raise it: upheld or rejected | Issued |
| Draft or Issued | Split between payers in percent; when issued, allocate an amount to a payer, then settle or release it | same state |
| Issued | Credit note | same state (the drawing says not built; it is built) |
| any, no money taken | Cancel, with the reason | Cancelled |
| Issued | Paid in full | Paid |

- **Price:** a new item or a new price is Proposed. A second person approves it (Active) or refuses it. The old price stays in use until then. The start date cannot be past, and two items cannot have the same name. An active item can be Retired.
- **Cover:** Recorded, then Active when the insurer says Eligible, then Ended. The answer can also be Not eligible or Inconclusive. Card, policy and member numbers, holder and dates are kept.
- **Prior permission:** Draft, Submitted, then Approved or Denied, and later Expired or Cancelled. The person who prepared it does not record the decision.

**Claim**

| From | Action | To |
|---|---|---|
| Draft | Prepare and check: service date, diagnosis code from the doctor, permission, document | Validated |
| Validated | Mark submitted, with a reference | Submitted |
| Validated | Revise as a new version | Draft |
| Submitted | Record the insurer's answer (paid, partial, or denied with codes); another person confirms | Adjudicated |
| Adjudicated | Record the exact amount received | Settled |
| Partial or denied | Appeal | Appealed, then Adjudicated again |
| Denied | Ask to write it off | Waiting for approval |
| Draft or Validated | Cancel | Cancelled |

One claim for an account. Nothing is sent to insurers by the system: it is sent outside and recorded here.

- **Insurer and rules:** a new insurer or changed terms are Proposed; a second person activates or refuses. An insurer can be suspended and reactivated. Rules (code, permission needed, appeal ground) are proposed, approved and retired.

## Finance manager flows

- **Approvals:** refunds, discounts, credit, exemptions and write-offs. A refusal needs a reason. Also payments to check on the statement, and shortcuts to shifts, drafts, disputes, prices and setup proposals.
- **Supplier bill:** Draft, Approved by another person, Paid with a voucher. The same supplier and amount are not recorded twice.
- **Ledger:** general ledger, trial balance, journals, chart of accounts, sub-accounts, cash and transfers, months, statements. A manual entry needs two lines at least and equal sides. An entry is corrected by a reversal, once.
- **Opening balance:** entered once and saved for approval. **Move money:** drawer to safe, safe to bank, mobile money to bank, no more than what is there.
- **Lock a month:** refused while a shift or a bank reconciliation is open. After that nothing is posted in that month.
- **Bank reconciliation:** start for one account, tick cleared lines, enter the statement balance, explain any difference, close. One open for an account; once closed it cannot change.
- **Billing setup:** currencies, ledger and system accounts, tax rates, charge codes, ways to pay, clearance rules, print templates. One person proposes, another approves.

## Printed sheets

Every sheet has a preview, paper size, language, print and export. A second print is marked as a copy.

| Job | Sheets |
|---|---|
| Cashier and finance | Payment receipt, advance acknowledgment, cash payment authorization, shift reconciliation, count sheet, daily cashier report, cash book, deposit slip to bank |
| All three | Hospital invoice, deposit receipt, discharge receipt, exit pass, price list |
| Billing and finance | Credit note and refund, statement, interim bill, charge request, proforma, instalment plan, exemption certificate, aged balance, claim form, prior authorization, eligibility slip, insurer batch statement, insurer remittance |
| Finance | Expense voucher, petty cash voucher, trial balance, journal, general ledger, balance sheet, income statement, bank reconciliation statement |

## Who they depend on

| Gives to | Gets from |
|---|---|
| Reception and triage: payment cleared, or not | Reception: people to pay, insurance checked, pay later |
| Ward: discharge clearance | Laboratory, imaging, pharmacy, consultation, theatre, ward: services to charge |
| Finance manager: requests, drawers and payments to check | Finance manager: decisions, active prices |
| Insurer: claims and permission requests, outside the system | Insurer: answers and money, recorded by hand |
| Patient: receipts and invoices | Doctor: diagnosis for the claim |
| Stock office: department requests | Stock office: stores journal for the books |

## Hand-offs checked in the code

**Received by the next person:** reception's payment choice and the cashier's payment reach the queue: `PaymentClearance.java` answers, `ConsultationEligibility.java` reads it, and the nurse and reception screens show it. Laboratory, imaging, consultation, dispensing, bed and theatre services become charges (`ChargeCaptureWorker.java`, `FolioCaptureWorker.java`). Refund, discount and credit requests, and shifts handed over, reach the finance manager (`cx/Approvals.tsx`, `cx/MyShift.tsx`). An approved refund comes back to the cashier (`cx/ReceiptsRefunds.tsx`).

**Not received, or lost on the way**

| Hand-off | What is wrong |
|---|---|
| Consultation fee to the cashier | The fee is put on a draft invoice (`ConsultationFeeService.java:56`). The desk reads issued invoices only (`ChargeCaptureService.java:143`). The list that shows these fees is on the old screen only (`BillingWorkbench.tsx:281`), which the drawn menu replaces (`BillingWorkbench.tsx:244`). Reception says "Sent to cashier" and the cashier does not see the person until someone issues the invoice |
| Posted charges to the cashier | Same cause: nothing drafts or issues them automatically. Billing drafts and another person issues |
| Bill and settle at discharge | It makes a draft and opens the desk with it (`cx/CashierDesk.tsx:233`). The desk does not list drafts, so no payment form opens |
| Deposit or direct payment to the bill | Applying it to a bill, and asking for a deposit refund, are only on the old folio screen (`PatientFoliosScreen.tsx:236`, `241`). The patient still shows the full balance |
| Approved deposit refund to the cashier | It can be decided on Approvals (`cx/Approvals.tsx:27`), but Pay back reads payment refunds only (`cx/ReceiptsRefunds.tsx:44`). Paying it is on the old screen (`Screens.tsx:1071`) |
| Insurance checked to the triage queue | Reception's drawing sends the person straight on. Clearance frees only "pay later" (`PaymentClearance.java:107`); an insured person waits at the cashier until the fee is paid or a claim share is recorded |
| Discharge clearance to the ward | Built on 22 December 2026 (clinical-core V1231, operations-core V1325), not yet run: the ward service asks billing before it frees the bed of an unpaid inpatient, and the Discharge clearance cards show the same answer. A death and an urgent transfer never wait; management can release a patient who cannot pay |
| Claim write-off to the finance manager | Done at once by one person (`cx/Insurance.tsx:282`). It never appears on Approvals |
| Written-off claim back to the account | The claim is closed (`InsuranceStore.java:786`), but the share stays with the insurer until someone releases it on the invoice |
| Payment status to laboratory | The laboratory page says it is not shown (`LabFlow.tsx:199`). Imaging can require a receipt number, typed by hand |

## Settings an administrator must choose

**Kept by the service today:** where the consultation fee is charged (triage arrival by default, or reception), hours of arrivals listed, notes and coins, reasons for a discount, bank charges account, currency names, census hour and minimum bed day, whether doses given on the ward and which ward rounds are charged, whether deposits must be settled before an account closes, SYSCOHADA lines, VAT rate for supplier bills, whether the statement is needed at the start of a reconciliation, and the clearance rules (check payment, accept insurance, credit, exemption, longest cover).

**Must be filled before the first payment:** currencies, ledger and system accounts, tax rates, charge codes and prices, the service list that links each service to a price, ways to pay, and print templates with the hospital's tax number.

**Asked by the screens but not found in the service or the settings register:** kinds of visit, how far back ward days can be charged, credit limit and end date, default days of credit, cancellation by request, tariff reference on a new item, Move money on My shift, print shortcuts on Reports, approval of opening balances, official ledger layout, the "not connected to insurers" note and the insurers' code systems. Until they exist the screens use their fallback.

## Built differently on purpose

- "My shift" is not repeated at the top of the Cashier desk: page actions never repeat the sidebar.
- Direct payment, deposit to bank and credit note are drawn as not built. The code for them is written and kept.
- Credit and exemption free the patient from the payment check. They do not lower the debt, so the bill stays on the desk. An approved one can be revoked.
- Billing and insurance have separate home pages: two jobs (owner, 16 December 2026). Billing setup asks every field the service needs, not only a code and a name.
- The drawing's sample history is not shown. Colours and icons follow the platform rules.

## Not built yet

- Payment for one category only: "Paying for" offers Everything.
- Which way a refund was given back. Only the reference is kept.
- One row for each patient on the desk: the list has one row for each invoice. "Resume payment" on the cashier's home.
- A list of all charges with posted and reversed ones: the page reads charges not yet invoiced.
- Several insurance form fields are drawn but not kept: courier slip, submission reference, why a request is cancelled, what a new version changes, and the text of an appeal.
- Booking a drawer surplus or shortage, and moving the drawer to the safe, when a shift closes. The close records the difference and its reason only.
- Lock a month does not check for an open shift or an open bank reconciliation (`LedgerReportService.java:401`); the person only ticks that it was checked.
- Payments, receipts and refunds lists stop at the latest 200, so an older receipt cannot be reached from the page.
- Payment through a mobile money or card operator: no operator is connected, so numbers are typed and checked by a person. Year-end closing and the tax return file are not built.
