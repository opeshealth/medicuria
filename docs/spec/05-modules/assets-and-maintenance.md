# Assets and maintenance

**State on 24 December 2026:** built; not accepted. All modules: [module table](README.md).

## What it is for

Registers equipment and buildings, plans preventive maintenance, records repairs and blocks unsafe equipment.

## Who uses it

- Biomedical and facilities technicians. Departments report faults. Directors and finance read.
- Jobs with its pages in their menu: Biomedical and facilities technician, Driver / ambulance crew, Finance manager, Hospital director, Radiographer, Radiologist, Receptionist, Statistician, Transport officer.
- The hospital director and the acting director read the registers of this module from their page **All registers**. Steps they have no right to are not offered.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- Equipment is registered, checked and put into service. The technician who records the first tests confirms them by their reference; the records office can do it instead (`commissioning_proof_by_records_office`, off).
- A department reports a fault. A work order is made, done and closed.
- The technician confirms the inspection that ends a repair. The records office can do it instead (`repair_proof_by_records_office`, off).
- Unsafe equipment cannot be used until it is returned to service.
- Preventive work and calibration follow a plan, and late work is shown.
- "Start work" takes a machine that is still in service out of service first.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Asset register | `/workforce/maintenance/asset-register` | Asset ID, type, location, operational status and next maintenance | Open asset |
| Asset detail and commissioning | `/workforce/maintenance/asset-detail-and-commissioning` | Serial, supplier, warranty, installation, commissioning evidence and safety status | Record commissioning decision |
| Maintenance work orders | `/workforce/maintenance/maintenance-work-orders` | Asset, fault, severity, technician, due time and downtime | Open work order |
| Maintenance execution | `/workforce/maintenance/maintenance-execution` | Findings, work, parts, calibration, tests and technician | Submit maintenance record |
| Asset return to service or retirement | `/workforce/maintenance/asset-return-to-service-or-retirement` | Safety tests, reviewer, restrictions, disposal evidence and status | Approve asset disposition |

Other pages in the menus: Equipment register, Commissioning, Work orders, Maintenance records, Return to service or retirement.

## Settings

9 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `disposal_methods` | Asset disposal methods | `[{"code": "SCRAP", "en": "Scrap", "fr": "Mise au rebut"},...` | on a page |
| `facility_categories` | Facility request categories | `[{"code": "ELECTRICAL", "en": "Electrical", "fr": "Électr...` | on a page |
| `hold_reasons` | Reasons for an equipment hold | `[{"code": "MANUFACTURER_RECALL", "en": "Manufacturer reca...` | on a page |
| `m23.maintenancePolicy` | Preventive maintenance intervals | `Safe default per safety class` | on a page |
| `planner_horizon_days` | Days ahead that maintenance is planned | `30` | on a page |
| `planner_stale_minutes` | Minutes without a planner run before it is shown as stale | `120` | on a page |
| `commissioning_proof_by_records_office` | The records office confirms the inspection before new equipment is put into service (1 = yes, 0 = no: the technician who records the tests does) | `0` | on a page |
| `repair_proof_by_records_office` | The records office confirms the inspection before a repair is finished, verified or the equipment returns to service (1 = yes, 0 = no: the person who does the step does) | `0` | on a page |
| `service_document_kinds` | Service document types | `[{"code": "SUPPLIER_REPORT", "en": "Supplier report", "fr...` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: operations-core. Contract: 1 file, 25 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (13, in the database of operations-core, schema `medicuria_operations`): `maintenance_*`, `pm_*`.
- Sends: own outbox, only counted by analytics-feed.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Shares one service with stores (M22), procurement (M21) and devices (M36).
- The records office can confirm an inspection when that setting is on.

## Not built or not proven

- The hospital must enter its equipment and maintenance plans.
- An automatic request for spare parts to the stores was not found or checked.
- None of the 40 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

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
