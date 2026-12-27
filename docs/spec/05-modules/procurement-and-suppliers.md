# Procurement and suppliers

**State on 24 December 2026:** built; not accepted. Step by step: [workflow page](../../workflows/15-stock-and-purchasing.md). All modules: [module table](README.md).

## What it is for

Handles purchase requests, approvals, orders, receipt and matching, and keeps the supplier list.

## Who uses it

- Procurement officers and storekeepers. The finance manager pays. The hospital director approves.
- Jobs with its pages in their menu: Billing officer, Finance manager, Pharmacist, Pharmacy technician, Procurement officer, Storekeeper.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- A request comes from a department or from a low stock level. Quotations are compared.
- Another person approves. The hospital can let the person who asked approve too (`requisition_approval_needs_second_person`, on), and let one person give both signatures (`two_signatures_need_second_person`, on). Two signatures above an amount is a setting (`two_signatures_above_minor`, off). It counts for supplier bills too.
- The order goes to the supplier on paper. Goods are received, checked and matched with the order and the invoice.
- The person who receives or matches confirms the papers. The records office can do it instead (`delivery_proof_by_records_office`, off).
- A supplier is paid only after order, delivery and invoice match (`supplier_payment_needs_match`, on), and not by the person who asked for or received the goods (`supplier_payment_separate_people`, on).
- Printed here: purchase order; goods receipt.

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

16 settings, from the settings register.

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

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: operations-core. Contract: 5 files, 75 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (28, in the database of operations-core, schema `medicuria_operations`): `procurement_*`, `m21_*`.
- Sends: own outbox, only counted by analytics-feed.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Goods go to stores (M22) and pharmacy (M13).
- The records office (M31) can confirm the papers when that setting is on.

## Not built or not proven

- No supplier is connected electronically.
- The hospital must enter its suppliers and prices.
- None of the 45 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

## Traceability

| Item | Values |
|---|---|
| Module ID | M21 |
| File stem | procurement-and-suppliers |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-m21-procurement-code-governance-routes-v1.json`, `medicuria-m21-procurement-ext-routes-v1.json`, `medicuria-m21-procurement-governance-routes-v1.json`, `medicuria-m21-procurement-routes-v1.json`, `medicuria-operations-m21-procurement-forms-v1.json` |
| Screens | M21-S01, M21-S02, M21-S03, M21-S04, M21-S05, M21-S06 |
| Requirement IDs (`registers/acceptance/specifications/procurement-and-suppliers.json`) | M21-SPEC-LIFECYCLE, M21-UX-PERSONAS, M21-UX-WORKFLOW, M21-S01-FIELDS, M21-S01-ACTION, M21-S02-FIELDS, M21-S02-ACTION, M21-S03-FIELDS, M21-S03-ACTION, M21-S04-FIELDS, M21-S04-ACTION, M21-S05-FIELDS, M21-S05-ACTION, M21-S06-FIELDS, M21-S06-ACTION, M21-PRINT-P15, M21-PRINT-P16, M21-UX01, M21-UX02, M21-UX03, M21-UX04, M21-UX05, M21-UX06, M21-UX07, M21-UX08, M21-UX09, M21-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-P15, PLATFORM-P16 |
| Other acceptance items (`registers/acceptance/modules/procurement-and-suppliers.json`) | M21-LIFECYCLE, M21-GATE-FUNCTIONAL, M21-GATE-API, M21-GATE-DATABASE, M21-GATE-WEB, M21-GATE-NATIVE, M21-GATE-SECURITY, M21-GATE-RELIABILITY, M21-GATE-INTEGRATION, M21-GATE-REPORTS, M21-GATE-OPERATIONS, M21-GATE-CLINICAL |
