# Stores

**Stage: 3 Checked.** A department asks for stock, the storekeeper receives, picks and issues it, the department confirms, and counts, recalls and disposals are recorded.  
**Next step to the following stage:** the hospital enters its first items and shelves, then a storekeeper receives, issues and counts one item without help.  
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** after the first week.

Step by step: [workflow page](../../workflows/15-stock-and-purchasing.md). All modules: [module table](README.md).

## What it is for

Keeps the hospital's general stock: receipt, inspection, issue, returns, counts and corrections. Medical consumables such as gloves and syringes may be kept here. Each department holds its own stock and its stock book. Medicines for admitted patients are given from the stock of the department; the pharmacy dispenses for patients who are not admitted and the medicines to take home (owner, 28 December 2026).

## Who uses it

- Storekeepers and procurement officers. Every department asks for stock and keeps its own cupboard.
- Jobs with its pages in their menu: Finance manager, Pharmacist, Pharmacy technician, Procurement officer, Storekeeper.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- Goods arrive and wait in quarantine until inspected (`receipt_quarantine_on_receipt`, on). A short shelf life needs a reason and a second approval.
- A department sends a request. The stock office approves, picks and issues it. The department confirms receipt.
- Each department sees and counts its own cupboard.
- **Department stock** (V1850, 28 December 2026): what a department confirms as received enters its stock, for a stock request (REQ) and for a medicine request (SR). The page shows what the department holds, what is low (nothing left, or below the par level), and the stock book: received, used, sent back, expired, counted, each line with who, when and the quantity held afterwards. A member of the department records a use, a return, a disposal or a count; no line takes more than the book holds, and a return, a disposal and a count that changes the figure need a note. The book is only ever added to. The cupboard figure of a ward par level is the same quantity, and the cupboard figures counted before open the book.
- The head of department opens it from "My department" (Request for the department, Open the department stock) and from Stock requests.
- **A dose given lowers the stock by itself** (V1851, 28 December 2026). A dose given on a ward for an order the department supplies writes one USED line in the book of the department of that ward, with the hospital number of the patient, the ward and the nurse; it is written once however often it is sent, and it is never refused for want of stock. When the book holds less than the dose takes, the quantity goes below zero (setting `department_stock_dose_below_zero`; off: it stops at zero and the line says what was missing) and the article is marked "to count" until somebody of the department counts it. A dose entered in error brings back what it took; an amended dose writes the difference (kind CORRECTED).
- The department of a ward: the one the administrator names in `ward_stock_units`, else the department with the code of the ward, else the one with its name, else a new department with the ward's name. The article: the one the department holds under the medicine's formulary entry, else the one whose name reads the same (letters and figures only), else a new article under the entry, so nothing is lost. Quantity: one counted unit per dose, unless the head of department wrote on the article how much one unit holds (500 mg per tablet): then the dose divided by it, rounded up.
- The head of department sets a reorder level per article (at or under it the article shows as low) and how much one unit holds.
- **Opening stock from Excel** (V1870, owner order of 28 December 2026). The storekeeper downloads a template made by the service (a real `.xlsx` with the hospital's categories, units in use and locations, headings in English and French, an example line that is ignored), fills one line per item, batch and location, and uploads it (`.xlsx`, or `.csv` saved from Excel). The check writes nothing and names every wrong line with its line number. A file without an error is sent in as one record with its lines; a leader the hospital picked applies it (`opening_stock_approvers`: head of the stores, finance manager, hospital director, administrator), never the sender unless the hospital lets one person do both (`opening_stock_second_person`). Applying is one transaction: missing items are created, batches recorded, and every quantity enters the ledger as an `OPENING_BALANCE` movement valued at the unit cost of its line, with the audit record. The same file (same SHA-256) is applied once. Medicines are refused here as everywhere in the general stores.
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
| Department stock | `/workforce/stock-requests/department-stock` | What the department holds, what is low, and its stock book with who and when | Record a use, a return, a disposal or a count |
| Opening stock from Excel | `/workforce/stores/opening-stock` | Template, check of the filled file line by line, totals, the files sent in with their state, who and when | Download template, upload filled file, send for approval or apply, refuse, print the applied file |

Other pages in the menus: Stock requests, Items, Batches and expiry, Receiving queue, Donations, Reports, Scan, Request queue, Picking queue, Issue notes, Ward par levels, Transfers, Returns, Loans and consignment, Stores and bins, Cold chain, Kits, Stock counts, Adjustments, Recall and quarantine, Disposal, Quality complaints, Store inspections, Count reconciliation, Issued vs received, Controlled register, Batch trace, Approval queue, Stock ledger, Period close, Ward consumption, Stock and accounts, Settings, New request, My requests, Deliveries to confirm, Audit trail.

## Settings

61 settings, from the settings register.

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
| `every_department_requests_medicines` | Every department may request medicines from the stores (1 = yes, 0 = only the departments in the list) | `1` | on a page |
| `department_stock_dose_below_zero` | A dose given may take the stock of the department below zero (1 = yes, 0 = the stock stops at zero) | `1` | on a page |
| `stock_request_decision_jobs` | Jobs that approve stock requests | `BY_RIGHT` | on a page |
| `ward_stock_units` | Department that holds the stock of a ward, where their names differ (WARD=DEPARTMENT pairs) | empty | on a page |
| `opening_stock_second_person` | An opening stock file is applied by another person than the one who sent it in (1 = yes, 0 = the same person may) | `1` | on a page |
| `opening_stock_approvers` | Leaders who may apply an opening stock file (one or more of STORES_MANAGER, FINANCE_MANAGER, HOSPITAL_DIRECTOR, ADMINISTRATOR) | `STORES_MANAGER,FINANCE_MANAGER` | on a page |
| `opening_stock_max_rows` | Most lines in one opening stock file | `5000` | on a page |
| `opening_stock_max_file_kb` | Largest opening stock file, in kilobytes | `2048` | on a page |
| `opening_stock_expired_batch_allowed` | An opening stock file may hold batches that have already expired (1 = yes, 0 = such a line is refused) | `0` | on a page |
| `opening_stock_new_location_allowed` | An opening stock file may name a location the stores do not know yet (1 = yes, 0 = such a line is refused) | `0` | on a page |
| `opening_stock_currency` | Currency of the unit costs in an opening stock file | `XAF` | on a page |
| `opening_stock_same_line_once` | An opening stock file may not load again an item, batch and location that an earlier file loaded (1 = refused, 0 = the quantity is added) | `1` | on a page |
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
| `stock_decision_approvers` | Leaders who may decide in the stores: adjustments, signed counts, gifts, loans, returned goods, disposals, recalls, release of goods held on arrival (one or more of STORES_MANAGER, FINANCE_MANAGER, HOSPITAL_DIRECTOR, ADMINISTRATOR) | `STORES_MANAGER,FINANCE_MANAGER` | on a page |
| `stock_month_approvers` | Leaders who may close and sign the month of the stores (same four jobs) | `STORES_MANAGER,FINANCE_MANAGER` | on a page |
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

- **Who may decide is a pick of jobs: written, not checked** (2 January 2027, owner order: "pick between leaders on who can approve"). `stock_decision_approvers` and `stock_month_approvers` replace the one right `m22:adjust` at the decision of an adjustment, the signature of a count, a gift, a loan, returned goods, a disposal, a recall, the release of goods held on arrival and the close and signature of the month (`StockApprovers`). The service only knows rights, not job names, so a job is told by the right only that job holds (head of the stores: `m22:approve` with `m22:receive`; finance manager: `m22:adjust`; director: `m22:disposal_approve`; administrator: `m22:settings_manage`), the same way as `opening_stock_approvers`; nothing sent by the browser is trusted. A hospital that gives these rights to other jobs must know this. The second-person rules and their database checks are unchanged; no database rule mirrors the pick itself, because none existed for the right it replaces. The tests with a real database pass (2 January 2027); nothing was seen on the demo.
- Still under `m22:adjust`, not under the pick: asking for an adjustment, a quarantine, a batch recall or a supplier return (starting the work, not deciding it), posting the stores journal, and the director's own approvals inbox. Returned goods are not yet a line of the approval queue (they are decided on the Returns page); gifts, loans and months to sign are.
- **Edit item corrects the name and the category** (`POST /office/items/{itemId}/identity`: right `m22:reorder`, version check, same-name check with confirmation, audit `ITEM_IDENTITY_CHANGED`), and **the Usage report takes a month** (`reports/usage?month=YYYY-MM`): written, not checked.
- A delivery of several lines is received on one screen and a refused line is named (`line` beside `error`): written, not checked.

- **Opening stock from Excel is written, not checked** (V1870). The new Java type-checks against the last built classes, and the reader and writer of the workbook ran in a scratch run; the service was not built, the migration was never applied to a database, `OpeningStockPgTest` has not run, the page was never opened in a browser, and the generated template has not yet been opened in Microsoft Excel. Next step: build, run the database test, then on the demo download the template, fill ten lines in Excel, upload, send, apply as finance manager, and see the quantities on Items and in the ledger, in English and French.
- Opening stock, what is not built: the pharmacy's medicines (they belong to the pharmacy service, which needs its own opening stock file); a list of allowed units (the unit is free text, the template lists the units in use); a job "stores manager" of its own (the head of the stores is the storekeeper who holds the supervisor rights to approve); the names of the people on the printed file (it prints the job and the dates); the link in the menu and on the Items page (one line each, listed in the pull request); the ledger pages show the new movement under its code until its word is added to `stock-words.ts`.
- **The same opening list saved again: written, not checked** (2 January 2027). A file is known by its bytes, so the same workbook saved again in Excel, or a corrected copy, adds its quantities a second time. The check and the lines of a waiting file now say which lines an earlier file loaded; the setting `opening_stock_same_line_once` (shipped 1) refuses them in the service and in PostgreSQL (V1950); at 0 the quantity is added and the page says so.
- **Goods sent back by a department: written, not checked** (2 January 2027). "Sent back to the stores" in the department's book now puts the return in the stores' list of returns, with the batch and bin of the last issue to that department; before, the goods left the book and nobody was told. A return the stores receive by themselves now leaves the department's book; before, the goods stood in both. Goods issued to a department by a voucher, without a request, now enter its book too (written, not checked).
- **A transfer on its way: written, not checked** (2 January 2027, V1952). It is received for less than was sent with a reason, or sent back whole; the rest stands again in the place it left. The value on its way is shown beside the stock value. What was really lost is then written off as any loss.
- **Medicines of a department and the pharmacy: written, not checked** (2 January 2027, V1951). What a department confirms or sends back is told to the pharmacy once, and its stock follows (see [pharmacy](pharmacy-dispensing.md)). Settings `medicine_receipts_lower_pharmacy_stock` (1), `medicine_return_to_quarantine` (1) and `medicine_stock_units` (PHARMACY). Nothing is carried, and the messages wait, until the installation has the connection `MEDICURIA_M22_PHARMACY_*`.
- **Parts of a repair: written, not checked** (2 January 2027, V1955). A part written on a work order makes one request to the stores (`work_order_part_asks_stores`, 1; department `work_order_part_unit`), or leaves the stock of that department when it holds enough. Receiving the request needs a member of that department.
- **Average cost and losses: written, not checked** (2 January 2027, V1954). The average counts accepted goods only. Goods refused at inspection or sent back to the supplier are no longer shown as losses or as destroyed.
- Opening stock, not proven: a file of several megabytes through the web server, and whether an administrator who holds only the settings right can open the stores pages at all (the service lets a picked administrator decide; the page guard may not).
- Department stock (V1850) and the doses that lower it (V1851) are written and not yet checked on the demo or with a real database: the migrations, the receipt into the book, the line of a dose, its correction, the page. The Java of both services was not compiled when it was written.
- Every department may ask the stores for medicines (`every_department_requests_medicines`, on) and chooses the medicine in the hospital's approved medicine list; when the list cannot be read, or the medicine is not in it, the name is written by hand, and a dose then finds the article by its name.
- The dose lines need the connection of the clinical service to the stores (`MEDICURIA_M09_STOCK_*`, see `deploy/production/CLINICAL_OPTIONAL_CONNECTIONS.md`). While it is not configured the doses wait, nothing is lost, and the department records the use by hand.
- Not built: charging the patient for a medicine the ward gives from its own stock; a batch and expiry per article of a department; an alert to the head of department when an article becomes low (it is shown on the page only).
- Any member of a department may ask the stores; that only the head asks, or that the head approves first, is the setting `request_head_approval_required` (off).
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

- 28 December 2026 (written, not checked): the stores controls forms open in front from head buttons (record lot, reorder level, transfer, count) and row buttons (destination, condition, disposition, adjustment); a saved step closes its form.
