# M19 routine payment clearance and the P11 receipt register

Owner decisions 1 and 11. Not independently verified. Issue #71 still gates M19.

## Clearance (V168, `PaymentClearance`)

The state is derived from the local ledger on every read, in this order. Amounts are integer minor units of the account's one currency.

| State | Cleared | Rule |
| --- | --- | --- |
| `DISPUTED` | No | An invoice of the account has an open dispute |
| `EXEMPT` | Yes | Approved exemption that has not expired |
| `NO_CHARGE` | No | Nothing is charged yet. A free visit needs an exemption |
| `PAID` | Yes | Confirmed funds cover every live charge |
| `INSURED` | Yes | Confirmed funds and authorised insurance cover it |
| `CREDIT` | Yes | The rest is within an approved credit limit that has not expired |
| `UNVERIFIED_ELECTRONIC` | No | A non-cash payment has no independent confirmation |
| `PARTIAL`, `UNPAID` | No | |

`GET clearance/visits/{visitRef}` (M03 only, `m19:clearance_read`) also answers `NO_ACCOUNT`. Every money command writes a changed state to `m19_clearance_decisions` with audit and outbox in the same transaction.

| Default | Basis |
| --- | --- |
| Cash in an open drawer and a gateway-confirmed payment are confirmed funds. Any other electronic payment needs a second person (`m19:payment_verify`) with a statement reference | Owner decision 1; segregation of duties |
| An insurer share counts only with a claim reference or once settled, and once per claim | No duplicate coverage |
| An approved refund lowers confirmed funds before it is paid out | The money is already promised back |
| Credit and exemption need a requester, a different approver, a basis reference and an end date. They never reduce the amount owed | Maker-checker; clearance is not payment |
| One account per visit, and the link never moves | A clearance cannot be reused |

## Settings the hospital changes itself

All are in M19 Setup. A maker drafts and a different person approves. A change applies to the next request, with no restart.

| Setting | Default | Bounds |
| --- | --- | --- |
| Clearance policy `routineCheck` | Yes | When off, M03 gets `NOT_REQUIRED`. The first look and the debt stay |
| `acceptInsurance`, `acceptCredit`, `acceptExemption` | Yes | |
| `maxCoverageDays` | 366 | 1 to 366 |
| `creditCurrency` with `maxCreditMinor` | No ceiling | Both or neither. Credit in another currency is then refused; nothing is converted |
| Receipt and document templates | None: prints as not official | Issuer name, tax number, address, series, footer, legal notice, per language |
| Fees, tax rates, payment methods, currencies, ledger accounts | None | As before |

Approving a policy (V170) retires the previous one in the same transaction. Not settings: a partial, disputed or unverified payment never clears, and every second-person rule.

## Receipts (V169, `BillingPrintService.printReceipt`)

- P11 (`m19_print_documents`) is the only register of receipt issues and reprints. `POST payments/{id}/receipt/print` with `{locale}` delegates to it. The database refuses a receipt print event from the former path.
- The copy number continues from the larger of the former audit counter and the P11 register, so a receipt printed before this change is a duplicate on its next print. No history row is rewritten.
- With no active P11 template the receipt still prints. It carries "NOT OFFICIAL / NON OFFICIEL", is stored with `official=false` and has no template. Taking a payment does not depend on a template.
- A print is stored and shown on M19-S05 with its copy number and official state.

Still needed: finance and the fiscal lead approve the bilingual template, the fields required by the jurisdiction, and real credit, exemption and insurance policies.

Deploy order: stop the operations service, apply V168 to V170, then start the new version. The former version cannot print receipts after V169.
