# Procurement and suppliers

**State:** Built; not accepted. Checked against the code on 23 December 2026. How the work goes, step by step: [workflow page](../../workflows/15-stock-and-purchasing.md). All modules: [module table](README.md).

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

Made from the settings register on 23 December 2026 (15 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `contract_ending_soon_days` | Days before a supplier contract ends when it is listed as ending soon | `60` | Yes |
| `delivery_on_time_grace_days` | Days after the due delivery date that a delivery still counts as on time | `0` | Yes |
| `m21.codeSets` | Procurement code lists | none (entered by the hospital) | Yes |
| `m21.procurementPolicy` | Procurement policy | none (entered by the hospital) | Yes |
| `match_tolerance_percent` | Three-way match tolerance (percent of the order value) | `2` | Yes |
| `procurement_forms_single_person_allowed` | One person may record and approve the same procurement form (1 = yes, 0 = no: a second person approves) | `0` | Yes |
| `quotation_validity_days` | Days a quotation entered on the comparison stays valid | `30` | Yes |
| `return_reasons` | Reasons for a return to supplier | `[{"code": "DAMAGED", "en": "Damaged", "fr": "Endommagé"},...` | Yes |
| `supplier_approval_needs_valid_documents` | Refuse to approve a supplier whose documents have expired (1 = yes, 0 = no) | `1` | Yes |
| `supplier_approval_opens_orders` | Approving a supplier makes it available for orders (1 = yes, 0 = no: a separate qualification proof is also needed) | `1` | Yes |
| `supplier_change_confirmation` | A change to a supplier's details waits for a second person's confirmation (1 = yes, 0 = no) | `1` | Yes |
| `supplier_document_kinds` | Supplier document types | `[{"code": "REGISTRATION", "en": "Registration", "fr": "Im...` | Yes |
| `supplier_payment_needs_match` | A supplier is paid only after order, delivery and invoice are matched (1 = yes, 0 = no) | `1` | Yes |
| `supplier_payment_separate_people` | The person who asked for or received the goods does not record the payment (1 = yes, 0 = no) | `1` | Yes |
| `two_signatures_above_minor` | Purchases above this amount need two signatures (smallest currency unit; 0 = off, one approval) | `0` | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
|---|---|---|---|---|
| A purchase approved by someone other than the requester | `workflowRules.procurement.purchase_approval` | On | hardcoded | Financial control. Nobody approves their own purchase (fixed). |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: operations-core. Contract: 5 files, 74 operations, 19 with a described answer.
- Acceptance: 0 of 45 items in `registers/acceptance/modules/procurement-and-suppliers.json` are verified. Engineering accepted: no.

## Known gaps (noted on 13 December, not all checked again)

The gaps noted on 13 December are closed in the code. Open points of the whole platform: [not built, not proven](../12-not-built-not-proven.md).

## Open decisions for the owner

None recorded.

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
