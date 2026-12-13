# Procurement and suppliers

**State:** Partly built. Checked against `main` 7a4c9c82a on 13 December 2026.

## Purpose

Handles purchase requests, approvals, orders, receipt and matching, and keeps the supplier list.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Finance manager, Procurement officer.
- Users named in the source architecture: Requester; procurement officer; approver.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Procurement requisitions | `/workforce/procurement/procurement-requisitions` | Requester, department, items, value, urgency and approval status | Open requisition |
| Requisition editor | `/workforce/procurement/requisition-editor` | Items, quantities, justification, budget reference and delivery need | Submit requisition |
| Purchase approval | `/workforce/procurement/purchase-approval` | Request, budget, quotations, conflicts of interest and approver | Approve requisition |
| Purchase order | `/workforce/procurement/purchase-order` | Supplier, items, price, terms, delivery dates and approval | Issue purchase order |
| Goods receipt and invoice matching | `/workforce/procurement/goods-receipt-and-invoice-matching` | Order, delivered quantities, condition, receipt and supplier invoice | Record matched receipt |
| Supplier directory and qualification | `/workforce/procurement/supplier-directory-and-qualification` | Supplier identity, contacts, terms, qualification documents and status | Update supplier qualification |

## Main workflows

- Life cycle: requisition → approved → ordered → received → matched → closed; separation of duties.
- Requisition, approve, order, receive and match; requester cannot approve their own restricted purchase.
- Nobody approves their own purchase.
- Printed output owned here: purchase order; goods receipt.

## Settings

Registered today in `registers/facility-settings.json` and `registers/facility-settings.d/`:

| Setting key | Meaning | Default |
|---|---|---|
| `m21.procurementPolicy` | Procurement policy | none (entered at installation) |
| `m21.codeSets` | Procurement code lists | none (entered at installation) |
| `return_reasons` | Reasons for a return to supplier | `[{"code": "DAMAGED", "en": "Damaged", "fr": "Endommagé"},...` |
| `supplier_document_kinds` | Supplier document types | `[{"code": "REGISTRATION", "en": "Registration", "fr": "Im...` |

Blockers and two-person rules found in the code, with the proposed setting (full list in [04-configuration.md](../04-configuration.md)):

| Rule | Setting | Default | Today | Reason |
|---|---|---|---|---|
| A purchase approved by someone other than the requester | `workflowRules.procurement.purchase_approval` | On | hardcoded | Financial control. Nobody approves their own purchase (fixed). |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Partly built. operations-core procurement (about 1,300 lines), 6 migrations, 4 route-list contracts, 3 web panels.
- Acceptance: 0 of 45 items in `registers/acceptance/modules/procurement-and-suppliers.json` are verified. Engineering accepted: no.

## Known gaps

- Contracts have no response schemas.

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M21 |
| File stem | procurement-and-suppliers |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | medicuria-m21-procurement-code-governance-routes-v1.json, medicuria-m21-procurement-ext-routes-v1.json, medicuria-m21-procurement-governance-routes-v1.json, medicuria-m21-procurement-routes-v1.json |
| Screens | M21-S01, M21-S02, M21-S03, M21-S04, M21-S05, M21-S06 |
| Requirement IDs (`registers/acceptance/specifications/procurement-and-suppliers.json`) | M21-SPEC-LIFECYCLE, M21-UX-PERSONAS, M21-UX-WORKFLOW, M21-S01-FIELDS, M21-S01-ACTION, M21-S02-FIELDS, M21-S02-ACTION, M21-S03-FIELDS, M21-S03-ACTION, M21-S04-FIELDS, M21-S04-ACTION, M21-S05-FIELDS, M21-S05-ACTION, M21-S06-FIELDS, M21-S06-ACTION, M21-PRINT-P15, M21-PRINT-P16, M21-UX01, M21-UX02, M21-UX03, M21-UX04, M21-UX05, M21-UX06, M21-UX07, M21-UX08, M21-UX09, M21-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-P15, PLATFORM-P16 |
| Other acceptance items (`registers/acceptance/modules/procurement-and-suppliers.json`) | M21-LIFECYCLE, M21-GATE-FUNCTIONAL, M21-GATE-API, M21-GATE-DATABASE, M21-GATE-WEB, M21-GATE-NATIVE, M21-GATE-SECURITY, M21-GATE-RELIABILITY, M21-GATE-INTEGRATION, M21-GATE-REPORTS, M21-GATE-OPERATIONS, M21-GATE-CLINICAL |
