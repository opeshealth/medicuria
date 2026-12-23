# Assets and maintenance

**State:** Built; not accepted. Checked against the code on 23 December 2026. All modules: [module table](README.md).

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

Made from the settings register on 23 December 2026 (7 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `disposal_methods` | Asset disposal methods | `[{"code": "SCRAP", "en": "Scrap", "fr": "Mise au rebut"},...` | Yes |
| `facility_categories` | Facility request categories | `[{"code": "ELECTRICAL", "en": "Electrical", "fr": "Électr...` | Yes |
| `hold_reasons` | Reasons for an equipment hold | `[{"code": "MANUFACTURER_RECALL", "en": "Manufacturer reca...` | Yes |
| `m23.maintenancePolicy` | Preventive maintenance intervals | `Safe default per safety class` | Yes |
| `planner_horizon_days` | Days ahead that maintenance is planned | `30` | Yes |
| `planner_stale_minutes` | Minutes without a planner run before it is shown as stale | `120` | Yes |
| `service_document_kinds` | Service document types | `[{"code": "SUPPLIER_REPORT", "en": "Supplier report", "fr...` | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
|---|---|---|---|---|
| Maintenance work verified by someone other than the technician | `workflowRules.maintenance.verification_second_person` | Off | hardcoded | Small technical teams. |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: operations-core. Contract: 1 file, 25 operations, 25 with a described answer.
- Acceptance: 0 of 40 items in `registers/acceptance/modules/assets-and-maintenance.json` are verified. Engineering accepted: no.

## Known gaps (noted on 13 December, not all checked again)

- Maintenance verification needs a second technician and a roster shift today (see Settings).

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M23 |
| File stem | assets-and-maintenance |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-m23-maintenance-v1.yaml` |
| Screens | M23-S01, M23-S02, M23-S03, M23-S04, M23-S05 |
| Requirement IDs (`registers/acceptance/specifications/assets-and-maintenance.json`) | M23-SPEC-LIFECYCLE, M23-UX-PERSONAS, M23-UX-WORKFLOW, M23-S01-FIELDS, M23-S01-ACTION, M23-S02-FIELDS, M23-S02-ACTION, M23-S03-FIELDS, M23-S03-ACTION, M23-S04-FIELDS, M23-S04-ACTION, M23-S05-FIELDS, M23-S05-ACTION, M23-UX01, M23-UX02, M23-UX03, M23-UX04, M23-UX05, M23-UX06, M23-UX07, M23-UX08, M23-UX09, M23-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/assets-and-maintenance.json`) | M23-LIFECYCLE, M23-GATE-FUNCTIONAL, M23-GATE-API, M23-GATE-DATABASE, M23-GATE-WEB, M23-GATE-NATIVE, M23-GATE-SECURITY, M23-GATE-RELIABILITY, M23-GATE-INTEGRATION, M23-GATE-REPORTS, M23-GATE-OPERATIONS, M23-GATE-CLINICAL |
