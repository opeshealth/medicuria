# 15. Stock and purchasing

**Who:** any department (asks), storekeeper (stock), procurement officer (buys), finance manager (pays), hospital director (approvals). Pharmacy staff keep the medicines.

```mermaid
flowchart TD
  A[Department asks for stock] --> B[Finance manager or head storekeeper approves] --> C{In stock?}
  C -->|Yes| D[Picked and issued] --> E[Another person confirms receipt]
  C -->|No| F[Purchase requisition] --> G[Quotations] --> H[Order approved]
  H --> I[Delivery received] --> J[Quarantine and inspection] --> K[Stock] --> D
  J --> L[Order, delivery and invoice matched] --> M[Supplier paid]
```

## Steps

1. **Stock requests**, `/workforce/stock-requests`: any department starts one on `/workforce/stock-requests/new`.
2. **Request queue**, `/workforce/stores/request-queue`: the finance manager or the head storekeeper approves. **Picking queue**, `/workforce/stores/picking-queue`: the goods are picked and issued.
3. The department confirms what it received. A short delivery is looked into.
4. **Reorder**, `/workforce/procurement/reorder`, and **Purchase requisitions**, `/workforce/procurement/purchase-requisitions`.
5. **Quotations**, `/workforce/procurement/quotations`, then **Purchase orders**, `/workforce/procurement/purchase-orders`.
6. **Receiving queue**, `/workforce/stores/receiving-queue`: count, lot, expiry. Accepted goods leave quarantine after inspection.
7. **Three-way match**, `/workforce/procurement/three-way-match`: order, delivery and invoice agree, then the supplier is paid.
8. **Stock counts**, `/workforce/stores/stock-counts`, and **Adjustments**, `/workforce/stores/adjustments`.
9. A problem with a lot: see [Recalled batch](#recalled-batch). Destroying goods: **Disposal**, `/workforce/stores/disposal`.

Medicines are kept by the pharmacy, not by the stock office. The stock office may hold gloves, syringes and dressings.

### Recalled batch

1. **Recall and quarantine**, `/workforce/stores/recall-and-quarantine`: the storekeeper writes the batch and the reason. All free stock of the batch is held at once. Stock of this batch that comes later is held too.
2. Each department that received the batch looks for it, sets it aside and answers with the quantity found, 0 as well. The finance manager can enter an answer for a department.
3. Destroy the held stock on **Disposal**, or return it to the supplier.
4. The finance manager presses "Close". The person who started the recall cannot close it.

Quarantine is for a doubt: departments are not asked, and closing it puts the stock back into use. Medicines are recalled in the pharmacy: see [Pharmacy](07-prescription-payment-and-pharmacy.md#recalled-batch).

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
| A recall cannot be closed | A department has not answered, stock is still held, or you started it. Get the answers, destroy or return the stock, and call the finance manager. |
| A picked batch is recalled | Undo the pick and pick another batch. |
| The match fails | Correct the invoice or record the missing delivery. |
| The delivery expires too soon | Give a reason; a second person approves. |

## Settings

| Setting | Default |
| --- | --- |
| `request_head_approval_required` | 0 (no) |
| `request_office_approval_required` | 0 (no) |
| `request_receipt_by_other_required` | 1 (yes) |
| `receipt_quarantine_on_receipt` | 1 (yes) |
| `recall_answers_required_to_close` | 1 (yes) |
| `recall_close_releases_stock` | 0 (no) |
| `recount_variance_percent` | 2 |
| `match_tolerance_percent` | 2 |
| `supplier_payment_needs_match`, `supplier_payment_separate_people` | 1 (yes) |
| `procurement_forms_single_person_allowed` | 0 (no) |
| `order_needs_budget` | 0 (no) |
| `two_signatures_above_minor` | 0 (off) |
| `requisition_approval_needs_second_person`, `two_signatures_need_second_person` | 1 (yes) |
| `stock_excursion_needs_second_person`, `stock_month_needs_second_person` | 1 (yes) |
| `cold_chain_min_celsius`, `cold_chain_max_celsius` | 2, 8 |

## Not built

- Automatic temperature probes and electronic orders to suppliers.

## For developers

`services/operations-core/src/main/java/org/medicuria/operations/StockOfficeService.java`, `services/operations-core/src/main/java/org/medicuria/operations/StockRequestService.java`, `services/operations-core/src/main/java/org/medicuria/operations/ProcurementService.java`.
