# 14. Cashier, billing and insurance

**Who:** cashier, billing officer, insurance officer, finance manager.

```mermaid
flowchart TD
  A[Service recorded] --> B{Has a price?}
  B -->|No| C[No-price list, finance sets the price] --> D
  B -->|Yes| D[Charge on the patient's account]
  D --> E{Who pays?}
  E -->|Patient| F[Cashier takes the payment, receipt]
  E -->|Insurer| G[Claim sent, answer recorded]
  G -->|Paid| H[Settled]
  G -->|Refused part| F
  F --> I[Shift counted and closed] --> J[Bank and ledger]
```

## Steps

1. **My shift**, `/workforce/billing/cashier-shift-reconciliation`: open the shift with the starting cash.
2. **Cashier desk**, `/workforce/billing/cashier-payment`: find the patient, choose the charges, take cash, card, transfer or mobile money, print the receipt.
3. **Receipts & refunds**, `/workforce/billing/payment-receipt`: reprint, or ask for a refund.
4. **Charges**, `/workforce/billing/charge-capture`, and **Invoices**, `/workforce/billing/invoice-review-and-issue`: the billing officer checks and issues.
5. A deposit, discount, credit or exemption is recorded on the **Patient accounts** page, `/workforce/billing/billing-account`. A discount or exemption is asked by one person and decided by another.
6. **Price list**, `/workforce/billing/billing-account?tab=prices`: one person proposes a price and another approves it.
7. Count and close the shift. A difference is written down.

### Insurance

1. **Eligibility**, `/workforce/insurance/desk/eligibility`: check the cover.
2. **Authorisation requests**, `/workforce/insurance/desk/authorisation-requests`, when the insurer asks for it.
3. **Claim preparation**, `/workforce/insurance/desk/claim-preparation`, then **Submission and answers**, `/workforce/insurance/desk/submission-and-answers`.
4. **Appeals and settlement**, `/workforce/insurance/desk/appeals-and-settlement`.

### Accounts

Expenses, bank reconciliation, the ledger and the reports are tabs of the billing pages of the finance manager. A closed month refuses new entries.

## What the system does by itself

- Creates each charge once, at the approved price, and puts it on the cashier desk.
- Puts a service without a price on a list, so that it is not lost.
- Gives the part refused by the insurer back to the patient's account.
- Keeps payments as they were recorded. A correction is a new line.

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| No open shift | Open your shift first. |
| No price | Finance adds the price; the charge then appears. |
| You asked for this discount | Another person decides. |
| Mobile money or transfer not confirmed | Check the operator's message or the statement, then confirm. |
| The month is closed | Record it in the month that is open. |

## Settings

| Setting | Default |
| --- | --- |
| `automatic_charges_go_to_cashier`, `cashier_collects_own_posted_charges` | 1 (yes) |
| `claim_refused_part_written_off` | 0 (the patient owes it) |
| `shift_close_second_person`, `credit_note_needs_second_person`, `charge_reversal_needs_second_person` | 0 (no) |
| `money_transfer_needs_second_person`, `payer_share_needs_second_person` | 0 (no) |
| `m19.clearancePolicy.maxCoverageDays` | 366 |

## Not built

- A direct link to mobile money operators, banks or insurers. Files, papers and messages are handled by hand.

## For developers

`services/operations-core/src/main/java/org/medicuria/operations/billing`, `services/insurance-core`, `apps/web/components/billing-and-cashier`.
