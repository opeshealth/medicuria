# 15. Stock and purchasing

**Who:** any department (asks), storekeeper (stock), procurement officer (buys), finance manager (pays), hospital director (approvals). Pharmacy staff keep the medicines.

```mermaid
flowchart TD
  A[Department asks for stock] --> B[Stock office approves] --> C{In stock?}
  C -->|Yes| D[Picked and issued] --> E[Another person confirms receipt]
  C -->|No| F[Purchase requisition] --> G[Quotations] --> H[Order approved]
  H --> I[Delivery received] --> J[Quarantine and inspection] --> K[Stock] --> D
  J --> L[Order, delivery and invoice matched] --> M[Supplier paid]
```

## Steps

1. **Stock requests**, `/workforce/stock-requests`: any department starts one on `/workforce/stock-requests/new`.
2. **Request queue**, `/workforce/stores/request-queue`: the stock office approves. **Picking queue**, `/workforce/stores/picking-queue`: the goods are picked and issued.
3. The department confirms what it received. A short delivery is looked into.
4. **Reorder**, `/workforce/procurement/reorder`, and **Purchase requisitions**, `/workforce/procurement/purchase-requisitions`.
5. **Quotations**, `/workforce/procurement/quotations`, then **Purchase orders**, `/workforce/procurement/purchase-orders`.
6. **Receiving queue**, `/workforce/stores/receiving-queue`: count, lot, expiry. Accepted goods leave quarantine after inspection.
7. **Three-way match**, `/workforce/procurement/three-way-match`: order, delivery and invoice agree, then the supplier is paid.
8. **Stock counts**, `/workforce/stores/stock-counts`, and **Adjustments**, `/workforce/stores/adjustments`.
9. A problem with a lot: **Recall and quarantine**, `/workforce/stores/recall-and-quarantine`. Destroying goods: **Disposal**, `/workforce/stores/disposal`.

Medicines are kept by the pharmacy, not by the stock office. The stock office may hold gloves, syringes and dressings.

## What the system does by itself

- Lists what is below its reorder level or near its expiry.
- Proposes the lot that expires first.
- Orders a new count when the difference is too large.
- Watches the cold room limits on the readings entered.

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| You issued these goods | Another person confirms the receipt. |
| The supplier is not approved | Approve the supplier; the documents must be valid. |
| The match fails | Correct the invoice or record the missing delivery. |
| The delivery expires too soon | Give a reason; a second person approves. |

## Settings

| Setting | Default |
| --- | --- |
| `request_head_approval_required` | 0 (no) |
| `request_office_approval_required` | 1 (yes) |
| `request_receipt_by_other_required` | 1 (yes) |
| `receipt_quarantine_on_receipt` | 1 (yes) |
| `recount_variance_percent` | 2 |
| `match_tolerance_percent` | 2 |
| `supplier_payment_needs_match`, `supplier_payment_separate_people` | 1 (yes) |
| `procurement_forms_single_person_allowed` | 0 (no) |
| `two_signatures_above_minor` | 0 (off) |
| `cold_chain_min_celsius`, `cold_chain_max_celsius` | 2, 8 |

## Not built

- Automatic temperature probes and electronic orders to suppliers.

## For developers

`services/operations-core/src/main/java/org/medicuria/operations/StockOfficeService.java`, `services/operations-core/src/main/java/org/medicuria/operations/StockRequestService.java`, `services/operations-core/src/main/java/org/medicuria/operations/ProcurementService.java`.
