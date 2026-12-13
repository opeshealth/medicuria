# Assets and maintenance

**State:** Partly built. Checked against `main` 7a4c9c82a on 13 December 2026.

## Purpose

Registers equipment and buildings, plans preventive maintenance, records repairs and blocks unsafe equipment.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Biomedical and facilities technician, Finance manager.
- The department-head tick adds this module's approval powers for: Biomedical and facilities technician.
- Users named in the source architecture: Biomedical engineer; facilities officer.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Asset register | `/workforce/maintenance/asset-register` | Asset ID, type, location, operational status and next maintenance | Open asset |
| Asset detail and commissioning | `/workforce/maintenance/asset-detail-and-commissioning` | Serial, supplier, warranty, installation, commissioning evidence and safety status | Record commissioning decision |
| Maintenance work orders | `/workforce/maintenance/maintenance-work-orders` | Asset, fault, severity, technician, due time and downtime | Open work order |
| Maintenance execution | `/workforce/maintenance/maintenance-execution` | Findings, work, parts, calibration, tests and technician | Submit maintenance record |
| Asset return to service or retirement | `/workforce/maintenance/asset-return-to-service-or-retirement` | Safety tests, reviewer, restrictions, disposal evidence and status | Approve asset disposition |

## Main workflows

- Life cycle: registered → commissioned → active → maintenance → returned/retired; unsafe devices unavailable.
- Register, commission, maintain and release asset; unsafe equipment is blocked from allocation.
- Unsafe equipment cannot be allocated.

## Settings

Registered today in `registers/facility-settings.json` and `registers/facility-settings.d/`:

| Setting key | Meaning | Default |
|---|---|---|
| `m23.maintenancePolicy` | Preventive maintenance intervals | `"Safe default per safety class"` |
| `facility_categories` | Facility request categories | `[{"code": "ELECTRICAL", "en": "Electrical", "fr": "Électr...` |
| `disposal_methods` | Asset disposal methods | `[{"code": "SCRAP", "en": "Scrap", "fr": "Mise au rebut"},...` |
| `hold_reasons` | Reasons for an equipment hold | `[{"code": "MANUFACTURER_RECALL", "en": "Manufacturer reca...` |
| `service_document_kinds` | Service document types | `[{"code": "SUPPLIER_REPORT", "en": "Supplier report", "fr...` |
| `planner_horizon_days` | Days ahead that maintenance is planned | `30` |
| `planner_stale_minutes` | Minutes without a planner run before it is shown as stale | `120` |

Blockers and two-person rules found in the code, with the proposed setting (full list in [04-configuration.md](../04-configuration.md)):

| Rule | Setting | Default | Today | Reason |
|---|---|---|---|---|
| Maintenance work verified by someone other than the technician | `workflowRules.maintenance.verification_second_person` | Off | hardcoded | Small technical teams. |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Partly built. operations-core maintenance (about 900 lines), 3 migrations, contract, CI for preventive maintenance.
- Acceptance: 0 of 40 items in `registers/acceptance/modules/assets-and-maintenance.json` are verified. Engineering accepted: no.

## Known gaps

- Maintenance verification needs a second technician and a roster shift today (see Settings).

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M23 |
| File stem | assets-and-maintenance |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | medicuria-m23-maintenance-v1.yaml |
| Screens | M23-S01, M23-S02, M23-S03, M23-S04, M23-S05 |
| Requirement IDs (`registers/acceptance/specifications/assets-and-maintenance.json`) | M23-SPEC-LIFECYCLE, M23-UX-PERSONAS, M23-UX-WORKFLOW, M23-S01-FIELDS, M23-S01-ACTION, M23-S02-FIELDS, M23-S02-ACTION, M23-S03-FIELDS, M23-S03-ACTION, M23-S04-FIELDS, M23-S04-ACTION, M23-S05-FIELDS, M23-S05-ACTION, M23-UX01, M23-UX02, M23-UX03, M23-UX04, M23-UX05, M23-UX06, M23-UX07, M23-UX08, M23-UX09, M23-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/assets-and-maintenance.json`) | M23-LIFECYCLE, M23-GATE-FUNCTIONAL, M23-GATE-API, M23-GATE-DATABASE, M23-GATE-WEB, M23-GATE-NATIVE, M23-GATE-SECURITY, M23-GATE-RELIABILITY, M23-GATE-INTEGRATION, M23-GATE-REPORTS, M23-GATE-OPERATIONS, M23-GATE-CLINICAL |
