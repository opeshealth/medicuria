# Stores

**Stage: 3 Checked.** A department asks for stock, the storekeeper receives, picks and issues it, the department confirms, and counts, recalls and disposals are recorded.  
**Next step to the following stage:** the hospital enters its first items and shelves, then a storekeeper receives, issues and counts one item without help.  
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** after the first week.

Step by step: [workflow page](../../workflows/15-stock-and-purchasing.md). All modules: [module table](README.md).

## What it is for

Keeps the hospital's general stock: receipt, inspection, issue, returns, counts and corrections. Medical consumables such as gloves and syringes may be kept here. Medicines for patients are dispensed by the pharmacy.

## Who uses it

- Storekeepers and procurement officers. Every department asks for stock and keeps its own cupboard.
- Jobs with its pages in their menu: Finance manager, Pharmacist, Pharmacy technician, Procurement officer, Storekeeper.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- Goods arrive and wait in quarantine until inspected (`receipt_quarantine_on_receipt`, on). A short shelf life needs a reason and a second approval.
- A department sends a request. The stock office approves, picks and issues it. The department confirms receipt.
- Each department sees and counts its own cupboard.
- Counts freeze the item, large differences are counted again, and every correction has a reason. A decision on a disposal or a correction keeps the words of the person who decided.
- **A recalled batch stays held** until the recall is closed. A passed inspection, an undone pick, a transfer or a correction does not free it, and the database refuses to issue it.
- A recall closes only when every department that received the batch has answered (`recall_answers_required_to_close`, on). Closing does not put the stock back into use (`recall_close_releases_stock`, off).
- Expiry dates, cold rooms and reorder levels are watched.
- Printed here: issue note; count sheet.
- Stock lists are never deleted; an administrator changes their status.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Stores inventory | `/workforce/stores/stores-inventory` | Item, location, available, reserved, reorder and unit | Open stock item |
| Stores receipt | `/workforce/stores/stores-receipt` | Item, quantity, unit, supplier, document, location and inspection | Receive goods |
| Stock request and issue | `/workforce/stores/stock-request-and-issue` | Requesting unit, items, quantities, destination and approval | Issue approved stock |
| Stock transfer and return | `/workforce/stores/stock-transfer-and-return` | Source, destination, custody, condition and quantity | Record movement |
| Stock count and adjustment | `/workforce/stores/stock-count-and-adjustment` | Expected quantity, counted quantity, variance, reason and approver | Approve adjustment |

Other pages in the menus: Stock requests, Items, Batches and expiry, Receiving queue, Donations, Reports, Scan, Request queue, Picking queue, Issue notes, Ward par levels, Transfers, Returns, Loans and consignment, Stores and bins, Cold chain, Kits, Stock counts, Adjustments, Recall and quarantine, Disposal, Quality complaints, Store inspections, Count reconciliation, Issued vs received, Controlled register, Batch trace, Approval queue, Stock ledger, Period close, Ward consumption, Stock and accounts, Settings, New request, My requests, Deliveries to confirm, Audit trail.

## Settings

48 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `adjustment_reasons` | Stock adjustment reasons | `[{"code": "DAMAGED", "en": "Damaged", "fr": "Endommagé"},...` | on a page |
| `cold_chain_freezer_celsius` | Freezer must be at or below this temperature (°C) | `-20` | on a page |
| `cold_chain_max_celsius` | Cold room highest permitted temperature (°C) | `8` | on a page |
| `cold_chain_min_celsius` | Cold room lowest permitted temperature (°C) | `2` | on a page |
| `count_frequency_a_days` | Count A-class items at least every this many days | `30` | on a page |
| `count_frequency_b_days` | Count B-class items at least every this many days | `90` | on a page |
| `count_frequency_c_days` | Count C-class items at least every this many days | `180` | on a page |
| `donation_min_shelf_life_days` | Minimum shelf life left when a donation is accepted (days) | `365` | on a page |
| `expiry_warning_days` | Days before expiry when a lot is listed as expiring | `30` | on a page |
| `m22.laboratory.mayRequestStock` | Laboratory staff may raise stock requests (1 = yes, 0 = no) | `1` | on a page |
| `m22.reorderLevels` | Stock reorder levels | none (the hospital enters it) | on a page |
| `medicine_request_units` | Departments that may request medicines from the stores | `[{"code": "PHARMACY", "en": "Pharmacy", "fr": "Pharmacie"}]` | on a page |
| `recall_answers_required_to_close` | A recall is closed only after every department that received the batch has answered (1 = yes, 0 = no) | `1` | on a page |
| `recall_close_releases_stock` | Closing a recall puts the stock still held back into use (1 = yes, 0 = no: it must first be destroyed or returned to the supplier) | `0` | on a page |
| `receipt_min_shelf_life_days` | Minimum shelf life left a delivery may arrive with without a reason and a second approval (days) | `90` | on a page |
| `receipt_quarantine_on_receipt` | Received goods wait in intake quarantine until inspected (1 = yes, 0 = no: accepted lots go straight to their bin) | `1` | on a page |
| `reception_stock_unit` | Stock request unit used by the Reception page (one code) | `[{"code": "RECEPTION", "en": "Reception", "fr": "Accueil"}]` | on a page |
| `recount_variance_percent` | Count variance (percent) above which a recount is ordered | `2` | on a page |
| `request_head_approval_required` | Department head approves a stock request before the stock office sees it (1 = yes, 0 = no) | `0` | on a page |
| `request_office_approval_required` | Stock office approves a department stock request before picking (1 = yes, 0 = no: a submitted request goes straight to picking) | `0` | on a page |
| `request_receipt_by_other_required` | The person who issued stock cannot confirm its receipt (1 = yes, 0 = no) | `1` | on a page |
| `request_unit_from_department` | A person's department in the staff register gives them its stock request unit (1 = yes, 0 = no: the stock office adds each person) | `1` | on a page |
| `retire_with_stock_allowed` | Allow an item, store or bin to be taken out of use while stock remains (1 = yes, what remains is used up, returned or written off; 0 = no, it must be at zero first) | `0` | on a page |
| `short_dated_acceptance` | Who accepts a delivery that expires soon | `OTHER_PERSON_NAMED` | on a page |
| `stock_forms_single_person_allowed` | One person may record and sign the same stock office form (1 = yes, 0 = no: a second person signs or witnesses) | `0` | on a page |
| `stock_show_batch_quick_actions` | Batches and expiry shows Use first and Dispose on each batch row (1 = shown, 0 = hidden) | `0` | on a page |
| `stock_show_count_freeze` | Stock counts page shows the freeze of stock movements during a count (1 = shown, 0 = hidden) | `1` | on a page |
| `stock_show_count_plan` | Stock counts page shows the cycle count plan by ABC and VEN class (1 = shown, 0 = hidden) | `0` | on a page |
| `stock_show_expiry_windows` | Batches and expiry shows the number of batches expiring within 30, 90 and 180 days (1 = shown, 0 = hidden) | `0` | on a page |
| `stock_show_other_screen_links` | Stock pages show the link to the earlier screen where the same work can be done (1 = shown, 0 = hidden) | `0` | on a page |
| `stock_show_send_to_finance` | Stock ledger shows Send to finance, which posts the closed month's stores journal (1 = shown, 0 = hidden) | `0` | on a page |
| `stores_journal_adjustment_gain_account` | Stores journal: stock found on count (SYSCOHADA 7588) | `7588` | on a page |
| `stores_journal_consumption_account` | Stores journal: consumption by departments (SYSCOHADA 6033, change in stock of other supplies) | `6033` | on a page |
| `stores_journal_inventory_account` | Stores journal: stock account (SYSCOHADA 32, other supplies) | `32` | on a page |
| `stores_journal_received_not_invoiced_account` | Stores journal: goods received not yet invoiced (SYSCOHADA 4081) | `4081` | on a page |
| `stores_journal_requires_signed_period` | Post the stores journal only after the closed month is signed by a second person (1 = yes, 0 = no: closing is enough) | `1` | on a page |
| `stores_journal_write_off_account` | Stores journal: stock written off, disposed of or lost (SYSCOHADA 6588) | `6588` | on a page |
| `ward_consumption_reasons` | Reasons recorded for a ward's consumption variance | `["MORE_PATIENTS", "WASTAGE", "STOCK_KEPT_ON_WARD", "RECOR...` | on a page |
| `adjustment_needs_second_person` | A stock adjustment is decided by another person than the one who asked for it or counted (1 = yes, 0 = no: the same person may) | `1` | on a page |
| `medicine_request_needs_second_person` | A pharmacy request to the stores is answered by another person than the one who asked (1 = yes, 0 = no: the same person may) | `1` | on a page |
| `stock_count_needs_second_person` | A stock count is checked and signed by another person than the one who counted (1 = yes, 0 = no: the same person may) | `1` | on a page |
| `stock_exit_needs_second_person` | A donation, a loan or a disposal is decided by another person than the one who recorded it (1 = yes, 0 = no: the same person may) | `1` | on a page |
| `stock_hold_needs_second_person` | A recall, a quarantine, a quality complaint or a count freeze is closed by another person than the one who opened it (1 = yes, 0 = no: the same person may) | `1` | on a page |
| `stock_check_needs_second_person` | Goods held on arrival and returned goods are released by another person than the one who received or inspected them (1 = yes, 0 = no: the same person may) | `1` | on a page |
| `stock_request_needs_second_person` | A department's stock request is decided by another person than the one who asked (1 = yes, 0 = no: the same person may) | `1` | on a page |
| `stock_excursion_needs_second_person` | After a temperature out of range, a batch is decided on and released by another person than the one who held it (1 = yes, 0 = no: the same person may) | `1` | on a page |
| `stock_month_needs_second_person` | A closed month of the stores is signed by another person than the one who closed it (1 = yes, 0 = no: the same person may) | `1` | on a page |
| `expiry_report_days` | Upper limits, in days before expiry, of the bands of the expiry report | `[30, 90, 180]` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: operations-core. Contract: 3 files, 148 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (43, in the database of operations-core, schema `medicuria_operations`): `stock_*`.
- Sends: own outbox, only counted by analytics-feed.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Receives goods from procurement (M21). Supplies pharmacy (M13), the kitchen (M26) and all departments.
- The person's department comes from human resources (M24).

## Done when

- [ ] The storekeeper receives a delivery with batch and expiry date, inspects it, and the balance is right.
- [ ] A nurse asks for gloves; the request stands in the storekeeper's queue without a telephone call.
- [ ] The storekeeper issues them, prints the issue note, and the balance goes down once.
- [ ] The nurse confirms what arrived; the person who issued it is refused.
- [ ] A count that differs from the system leads to a correction with a reason, decided by another person.
- [ ] A recalled batch cannot be picked or issued, and each department that received it is asked.
- [ ] A cashier who tries to issue stock is refused.
- [ ] The same work is done once in French, and one stock request once on a phone.

## Not built or not proven

- The hospital must enter its items, shelves and reorder levels.
- No temperature sensor is connected; readings are typed.
- Automatic tests use invented data; they are not hospital approval.

## For developers

| Item | Values |
|---|---|
| Module ID | M22 |
| File stem | stores |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-operations-m22-stock-requests-v1.json`, `medicuria-operations-m22-stores-v1.json`, `medicuria-operations-m22-transfers-returns-v1.yaml` |
