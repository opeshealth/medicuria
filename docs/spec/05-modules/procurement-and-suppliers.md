# Procurement and suppliers

**Stage: 3 Checked.** A purchase goes from the request through quotations, approval, order, delivery and invoice match to the supplier payment.  
**Next step to the following stage:** the procurement officer, the storekeeper and the finance manager take one invented purchase from request to payment on the demo without help.  
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** after the first week.

Step by step: [workflow page](../../workflows/15-stock-and-purchasing.md). All modules: [module table](README.md).

## What it is for

Handles purchase requests, approvals, orders, receipt and matching, and keeps the supplier list.

## Who uses it

- Procurement officers and storekeepers. The finance manager pays. The hospital director approves.
- Jobs with its pages in their menu: Billing officer, Finance manager, Pharmacist, Pharmacy technician, Procurement officer, Storekeeper.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- A request comes from a department or from a low stock level. Quotations are compared.
- Another person approves. The hospital can let the person who asked approve too (`requisition_approval_needs_second_person`, on), and let one person give both signatures (`two_signatures_need_second_person`, on). Two signatures above an amount is a setting (`two_signatures_above_minor`, off). It counts for supplier bills too.
- The hospital picks the jobs that approve purchase requests (`purchase_decision_jobs`, `BY_RIGHT`: whoever holds the right, as before). The service and PostgreSQL (V1940) read it. Written, not checked.
- The order goes to the supplier on paper. Goods are received, checked and matched with the order and the invoice.
- The person who receives or matches confirms the papers. The records office can do it instead (`delivery_proof_by_records_office`, off).
- A supplier is paid only after order, delivery and invoice match (`supplier_payment_needs_match`, on), and not by the person who asked for or received the goods (`supplier_payment_separate_people`, on).
- Printed here: purchase requisition; request for quotation; purchase order; goods receipt note; supplier statement.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Procurement requisitions | `/workforce/procurement/procurement-requisitions` | Requester, department, items, value, urgency and approval status | Open requisition |
| Requisition editor | `/workforce/procurement/requisition-editor` | Items, quantities, justification, budget reference and delivery need | Submit requisition |
| Purchase approval | `/workforce/procurement/purchase-approval` | Request, budget, quotations, conflicts of interest and approver | Approve requisition |
| Purchase order | `/workforce/procurement/purchase-order` | Supplier, items, price, terms, delivery dates and approval | Issue purchase order |
| Goods receipt and invoice matching | `/workforce/procurement/goods-receipt-and-invoice-matching` | Order, delivered quantities, condition, receipt and supplier invoice | Record matched receipt |
| Supplier directory and qualification | `/workforce/procurement/supplier-directory-and-qualification` | Supplier identity, contacts, terms, qualification documents and status | Update supplier qualification |

Other pages in the menus: Reorder, Purchase requisitions, Quotations, Purchase orders, Invoice matching, Suppliers, Supplier categories, Budgets, Three-way match, Supplier statements.

## Settings

25 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `contract_ending_soon_days` | Days before a supplier contract ends when it is listed as ending soon | `60` | on a page |
| `delivery_on_time_grace_days` | Days after the due delivery date that a delivery still counts as on time | `0` | on a page |
| `delivery_proof_by_records_office` | The records office confirms the delivery papers and the invoice before a purchase moves on (1 = yes, 0 = no: the person who receives or matches does) | `0` | on a page |
| `m21.codeSets` | Procurement code lists | none (the hospital enters it) | on a page |
| `m21.procurementPolicy` | Procurement policy | none (the hospital enters it) | on a page |
| `match_tolerance_percent` | Three-way match tolerance (percent of the order value) | `2` | on a page |
| `procurement_forms_single_person_allowed` | One person may record and approve the same procurement form (1 = yes, 0 = no: a second person approves) | `0` | on a page |
| `order_needs_budget` | An order needs a budget of the department that pays (1 = yes, 0 = no: without a budget the order goes out and is marked) | `0` | on a page |
| `purchase_decision_jobs` | Jobs that approve purchase requests | `BY_RIGHT` | on a page |
| `quotation_validity_days` | Days a quotation entered on the comparison stays valid | `30` | on a page |
| `return_reasons` | Reasons for a return to supplier | `[{"code": "DAMAGED", "en": "Damaged", "fr": "Endommagé"},...` | on a page |
| `supplier_approval_needs_valid_documents` | Refuse to approve a supplier whose documents have expired (1 = yes, 0 = no) | `1` | on a page |
| `supplier_approval_opens_orders` | Approving a supplier makes it available for orders (1 = yes, 0 = no: a separate qualification proof is also needed) | `1` | on a page |
| `supplier_change_confirmation` | A change to a supplier's details waits for a second person's confirmation (1 = yes, 0 = no) | `1` | on a page |
| `supplier_document_kinds` | Supplier document types | `[{"code": "REGISTRATION", "en": "Registration", "fr": "Im...` | on a page |
| `supplier_payment_needs_match` | A supplier is paid only after order, delivery and invoice are matched (1 = yes, 0 = no) | `1` | on a page |
| `supplier_payment_separate_people` | The person who asked for or received the goods does not record the payment (1 = yes, 0 = no) | `1` | on a page |
| `supplier_invoice_needs_second_person` | The invoice of a purchase is matched and paid by a second person (1 = yes, 0 = no: the same person may) | `1` | on a page |
| `two_signatures_above_minor` | Purchases and supplier bills above this amount need two signatures (smallest currency unit; 0 = off, one approval) | `0` | on a page |
| `purchasing_rules_need_second_person` | The purchasing lists and the buying policy are put in force by another person than the one who proposed them (1 = yes, 0 = no: the same person may) | `1` | on a page |
| `supplier_approval_needs_second_person` | A supplier, or a change to it, is approved by another person than the one who recorded it (1 = yes, 0 = no: the same person may) | `1` | on a page |
| `receipt_needs_second_person` | Goods are received into stock by another person than the one who asked for or ordered them (1 = yes, 0 = no: the same person may) | `1` | on a page |
| `requisition_approval_needs_second_person` | A purchase request is approved or refused by another person than the one who asked (1 = yes, 0 = no: the same person may) | `1` | on a page |
| `two_signatures_need_second_person` | The two signatures of a large purchase are given by two people (1 = yes, 0 = no: one person may give both) | `1` | on a page |
| `stock_requisition_jobs` | Jobs that may raise a purchase requisition, from Reorder or by hand (one or more of STORES_MANAGER, PROCUREMENT_OFFICER, PHARMACY_TECHNICIAN) | `STORES_MANAGER,PROCUREMENT_OFFICER,PHARMACY_TECHNICIAN` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: operations-core. Contract: 5 files, 77 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (28, in the database of operations-core, schema `medicuria_operations`): `procurement_*`, `m21_*`.
- Sends: own outbox, only counted by analytics-feed.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Goods go to stores (M22) and pharmacy (M13).
- The records office (M31) can confirm the papers when that setting is on.

## Done when

- [ ] The procurement officer writes a purchase request with its items, closes the page, opens it again and it is there.
- [ ] Another person approves it; the person who asked is refused while the setting asks for a second person.
- [ ] The purchase order is printed with the hospital name, supplier, items and total, and the supplier can read it.
- [ ] The storekeeper receives part of the order; the stock shows it as waiting for inspection and the order shows what is still missing.
- [ ] An invoice with a wrong amount does not match, and the supplier cannot be paid from it.
- [ ] The finance manager pays a matched invoice once; pressing again does not pay twice.
- [ ] A nurse who opens the purchasing pages is refused.
- [ ] The same work is done once in French.

## Not built or not proven

- **Refused goods delivered again: written, not checked** (2 January 2027, V1953). Refused quantities may come again on the same order, each once, also after it was closed (`replacement_of_rejected_goods_allowed`, 1). The invoice is compared with the goods kept, and no more is paid than they are worth; a credit note received lowers it too. An order still has one invoice.
- **Budgets of refused orders: written, not checked** (2 January 2027). Rejecting an order gives its budget back; an order with a delivery can no longer be rejected. Another limit for an existing budget is refused instead of ignored.
- **Who may raise a requisition is a pick of jobs: written, not checked** (2 January 2027). `stock_requisition_jobs` replaces the one right `m21:create` for a new requisition, by hand and from Reorder. The job is told by the rights of the verified grant (head of the stores: `m22:approve` with `m22:receive`; procurement officer: `m21:order`; pharmacy technician: `m21:create` without `m21:order`), never by the request. A picked person who holds no right to send a requisition has a Reorder requisition sent for approval at once; its approval by another person is unchanged. Not compiled, PostgreSQL tests written and not run, not seen on the demo.
- A requisition takes up to fifty lines (`moreLines`), and the refusal of one line of a delivery of several lines names the line: written, not checked.

- No supplier is connected electronically.
- The hospital must enter its suppliers and prices.
- Automatic tests use invented data; they are not hospital approval.

## For developers

| Item | Values |
|---|---|
| Module ID | M21 |
| File stem | procurement-and-suppliers |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-m21-procurement-code-governance-routes-v1.json`, `medicuria-m21-procurement-ext-routes-v1.json`, `medicuria-m21-procurement-governance-routes-v1.json`, `medicuria-m21-procurement-routes-v1.json`, `medicuria-operations-m21-procurement-forms-v1.json` |
