# Stores

**State:** Built; not accepted. Checked against the code on 23 December 2026. How the work goes, step by step: [workflow page](../../workflows/15-stock-and-purchasing.md). All modules: [module table](README.md).

## Purpose

Keeps general (non-medicine) stock: receipt, inspection, issue, returns, counts and adjustments.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Finance manager, Storekeeper.
- The department-head tick adds this module's approval powers for: Storekeeper.
- Users named in the source architecture: Storekeeper; stock approver.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Stores inventory | `/workforce/stores/stores-inventory` | Item, location, available, reserved, reorder and unit | Open stock item |
| Stores receipt | `/workforce/stores/stores-receipt` | Item, quantity, unit, supplier, document, location and inspection | Receive goods |
| Stock request and issue | `/workforce/stores/stock-request-and-issue` | Requesting unit, items, quantities, destination and approval | Issue approved stock |
| Stock transfer and return | `/workforce/stores/stock-transfer-and-return` | Source, destination, custody, condition and quantity | Record movement |
| Stock count and adjustment | `/workforce/stores/stock-count-and-adjustment` | Expected quantity, counted quantity, variance, reason and approver | Approve adjustment |

## Main workflows

- Life cycle: receive → quarantine/available → reserve → issue → return/adjust; stock never silently overwritten.
- Receive, inspect, make available, issue and count; adjustments require explained movements.
- Stock is never silently overwritten; every adjustment is an explained movement.
- Stock lists are institutional data and are never deleted by an agent.

## Settings

Made from the settings register on 23 December 2026 (35 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `adjustment_reasons` | Stock adjustment reasons | `[{"code": "DAMAGED", "en": "Damaged", "fr": "Endommagé"},...` | Yes |
| `cold_chain_freezer_celsius` | Freezer must be at or below this temperature (°C) | `-20` | Yes |
| `cold_chain_max_celsius` | Cold room highest permitted temperature (°C) | `8` | Yes |
| `cold_chain_min_celsius` | Cold room lowest permitted temperature (°C) | `2` | Yes |
| `count_frequency_a_days` | Count A-class items at least every this many days | `30` | Yes |
| `count_frequency_b_days` | Count B-class items at least every this many days | `90` | Yes |
| `count_frequency_c_days` | Count C-class items at least every this many days | `180` | Yes |
| `donation_min_shelf_life_days` | Minimum shelf life left when a donation is accepted (days) | `365` | Yes |
| `expiry_warning_days` | Days before expiry when a lot is listed as expiring | `30` | Yes |
| `m22.laboratory.mayRequestStock` | Laboratory staff may raise stock requests (1 = yes, 0 = no) | `1` | Yes |
| `m22.reorderLevels` | Stock reorder levels | none (entered by the hospital) | Yes |
| `medicine_request_units` | Departments that may request medicines from the stores | `[{"code": "PHARMACY", "en": "Pharmacy", "fr": "Pharmacie"}]` | Yes |
| `receipt_min_shelf_life_days` | Minimum shelf life left a delivery may arrive with without a reason and a second approval (days) | `90` | Yes |
| `receipt_quarantine_on_receipt` | Received goods wait in intake quarantine until inspected (1 = yes, 0 = no: accepted lots go straight to their bin) | `1` | Yes |
| `reception_stock_unit` | Stock request unit used by the Reception page (one code) | `[{"code": "RECEPTION", "en": "Reception", "fr": "Accueil"}]` | Yes |
| `recount_variance_percent` | Count variance (percent) above which a recount is ordered | `2` | Yes |
| `request_head_approval_required` | Department head approves a stock request before the stock office sees it (1 = yes, 0 = no) | `0` | Yes |
| `request_office_approval_required` | Stock office approves a department stock request before picking (1 = yes, 0 = no: a submitted request goes straight to picking) | `1` | Yes |
| `request_receipt_by_other_required` | The person who issued stock cannot confirm its receipt (1 = yes, 0 = no) | `1` | Yes |
| `request_unit_from_department` | A person's department in the staff register gives them its stock request unit (1 = yes, 0 = no: the stock office adds each person) | `1` | Yes |
| `retire_with_stock_allowed` | Allow an item, store or bin to be taken out of use while stock remains (1 = yes, what remains is used up, returned or written off; 0 = no, it must be at zero first) | `0` | Yes |
| `stock_forms_single_person_allowed` | One person may record and sign the same stock office form (1 = yes, 0 = no: a second person signs or witnesses) | `0` | Yes |
| `recall_answers_required_to_close` | A recall is closed only once every department that received the batch has said what is left (1 = yes, 0 = no) | `1` | Yes |
| `recall_close_releases_stock` | Closing a recall gives the stock still held back to use (1 = yes, 0 = no: it must first be destroyed or sent back) | `0` | Yes |
| `stock_show_batch_quick_actions` | Batches and expiry shows Use first and Dispose on each batch row (1 = shown, 0 = hidden) | `1` | Yes |
| `stock_show_count_freeze` | Stock counts page shows the freeze of stock movements during a count (1 = shown, 0 = hidden) | `1` | Yes |
| `stock_show_count_plan` | Stock counts page shows the cycle count plan by ABC and VEN class (1 = shown, 0 = hidden) | `1` | Yes |
| `stock_show_expiry_windows` | Batches and expiry shows the number of batches expiring within 30, 90 and 180 days (1 = shown, 0 = hidden) | `1` | Yes |
| `stock_show_other_screen_links` | Stock pages show the link to the earlier screen where the same work can be done (1 = shown, 0 = hidden) | `1` | Yes |
| `stock_show_send_to_finance` | Stock ledger shows Send to finance, which posts the closed month's stores journal (1 = shown, 0 = hidden) | `1` | Yes |
| `stores_journal_adjustment_gain_account` | Stores journal: stock found on count (SYSCOHADA 7588) | `7588` | Yes |
| `stores_journal_consumption_account` | Stores journal: consumption by departments (SYSCOHADA 6033, change in stock of other supplies) | `6033` | Yes |
| `stores_journal_inventory_account` | Stores journal: stock account (SYSCOHADA 32, other supplies) | `32` | Yes |
| `stores_journal_received_not_invoiced_account` | Stores journal: goods received not yet invoiced (SYSCOHADA 4081) | `4081` | Yes |
| `stores_journal_requires_signed_period` | Post the stores journal only after the closed month is signed by a second person (1 = yes, 0 = no: closing is enough) | `1` | Yes |
| `stores_journal_write_off_account` | Stores journal: stock written off, disposed of or lost (SYSCOHADA 6588) | `6588` | Yes |
| `ward_consumption_reasons` | Reasons recorded for a ward's consumption variance | `["MORE_PATIENTS", "WASTAGE", "STOCK_KEPT_ON_WARD", "RECOR...` | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
|---|---|---|---|---|
| A stock adjustment approved by someone other than the requester and counter | `workflowRules.stock.adjustment_second_approval` | On | hardcoded | Financial control. |
| Returned goods disposition by someone other than the returner and inspector | `workflowRules.stock.return_disposition_second_person` | Off | hardcoded | Shortest real path. |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: operations-core. Contract: 3 files, 145 operations, 34 with a described answer.
- Acceptance: 0 of 41 items in `registers/acceptance/modules/stores.json` are verified. Engineering accepted: no.

## Known gaps (noted on 13 December, not all checked again)

The gaps noted on 13 December are closed in the code. Open points of the whole platform: [not built, not proven](../12-not-built-not-proven.md).

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M22 |
| File stem | stores |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-operations-m22-stock-requests-v1.json`, `medicuria-operations-m22-stores-v1.json`, `medicuria-operations-m22-transfers-returns-v1.yaml` |
| Screens | M22-S01, M22-S02, M22-S03, M22-S04, M22-S05 |
| Requirement IDs (`registers/acceptance/specifications/stores.json`) | M22-SPEC-LIFECYCLE, M22-UX-PERSONAS, M22-UX-WORKFLOW, M22-S01-FIELDS, M22-S01-ACTION, M22-S02-FIELDS, M22-S02-ACTION, M22-S03-FIELDS, M22-S03-ACTION, M22-S04-FIELDS, M22-S04-ACTION, M22-S05-FIELDS, M22-S05-ACTION, M22-PRINT-P16, M22-UX01, M22-UX02, M22-UX03, M22-UX04, M22-UX05, M22-UX06, M22-UX07, M22-UX08, M22-UX09, M22-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/stores.json`) | M22-LIFECYCLE, M22-GATE-FUNCTIONAL, M22-GATE-API, M22-GATE-DATABASE, M22-GATE-WEB, M22-GATE-NATIVE, M22-GATE-SECURITY, M22-GATE-RELIABILITY, M22-GATE-INTEGRATION, M22-GATE-REPORTS, M22-GATE-OPERATIONS, M22-GATE-CLINICAL |
