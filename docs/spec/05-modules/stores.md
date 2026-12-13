# Stores

**State:** Partly built. Checked against `main` 7a4c9c82a on 13 December 2026.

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

Registered today in `registers/facility-settings.json` and `registers/facility-settings.d/`:

| Setting key | Meaning | Default |
|---|---|---|
| `m22.reorderLevels` | Stock reorder levels | none (entered at installation) |
| `expiry_warning_days` | Days before expiry when a lot is listed as expiring | `30` |
| `adjustment_reasons` | Stock adjustment reasons | `[{"code": "DAMAGED", "en": "Damaged", "fr": "Endommagé"},...` |

Blockers and two-person rules found in the code, with the proposed setting (full list in [04-configuration.md](../04-configuration.md)):

| Rule | Setting | Default | Today | Reason |
|---|---|---|---|---|
| A stock adjustment approved by someone other than the requester and counter | `workflowRules.stock.adjustment_second_approval` | On | hardcoded | Financial control. |
| Returned goods disposition by someone other than the returner and inspector | `workflowRules.stock.return_disposition_second_person` | Off | hardcoded | Shortest real path. |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Partly built. operations-core stock control (about 700 lines), 5 migrations, route-list contract, stores control panel.
- Acceptance: 0 of 41 items in `registers/acceptance/modules/stores.json` are verified. Engineering accepted: no.

## Known gaps

- Contract has no response schemas.

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M22 |
| File stem | stores |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | medicuria-operations-m22-stores-v1.json |
| Screens | M22-S01, M22-S02, M22-S03, M22-S04, M22-S05 |
| Requirement IDs (`registers/acceptance/specifications/stores.json`) | M22-SPEC-LIFECYCLE, M22-UX-PERSONAS, M22-UX-WORKFLOW, M22-S01-FIELDS, M22-S01-ACTION, M22-S02-FIELDS, M22-S02-ACTION, M22-S03-FIELDS, M22-S03-ACTION, M22-S04-FIELDS, M22-S04-ACTION, M22-S05-FIELDS, M22-S05-ACTION, M22-PRINT-P16, M22-UX01, M22-UX02, M22-UX03, M22-UX04, M22-UX05, M22-UX06, M22-UX07, M22-UX08, M22-UX09, M22-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/stores.json`) | M22-LIFECYCLE, M22-GATE-FUNCTIONAL, M22-GATE-API, M22-GATE-DATABASE, M22-GATE-WEB, M22-GATE-NATIVE, M22-GATE-SECURITY, M22-GATE-RELIABILITY, M22-GATE-INTEGRATION, M22-GATE-REPORTS, M22-GATE-OPERATIONS, M22-GATE-CLINICAL |
