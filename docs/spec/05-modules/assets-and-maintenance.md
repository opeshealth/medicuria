# Assets and maintenance

**Stage: 3 Checked.** A nurse or technician reports a faulty machine on a computer; the technician repairs it, a second person checks it, and it returns to service.  
**Next step to the following stage:** the technician enters ten real machines, and a nurse reports one fault that the technician closes, without help.  
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** after the first week.

All modules: [module table](README.md).

## What it is for

Registers equipment and buildings, plans preventive maintenance, records repairs and blocks unsafe equipment.

## Who uses it

- Biomedical and facilities technicians. Nurses, triage nurses, theatre nurses, midwives and ward managers report faults. Directors and finance read.
- Jobs with its pages in their menu: Biomedical and facilities technician, Driver / ambulance crew, Finance manager, Hospital director, Radiographer, Radiologist, Receptionist, Statistician, Transport officer.
- The hospital director and the acting director read the registers of this module from their page **All registers**. Steps they have no right to are not offered.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- Equipment is registered, checked and put into service. The technician who records the first tests confirms them by their reference; the records office can do it instead (`commissioning_proof_by_records_office`, off).
- A department reports a fault. A work order is made, done and closed.
- A fault of a room or of a thing that is not in the equipment list (a leaking tap, a broken light, a door) is reported from the same form: choose "Not in the equipment list" and write the place. It stands in the same list. The technician chooses its kind (`facility_categories`) when starting the work and writes what was done; another person closes it, or sends it back.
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

14 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `disposal_methods` | Asset disposal methods | `[{"code": "SCRAP", "en": "Scrap", "fr": "Mise au rebut"},...` | on a page |
| `facility_categories` | Facility request categories | `[{"code": "ELECTRICAL", "en": "Electrical", "fr": "Électr...` | on a page |
| `hold_reasons` | Reasons for an equipment hold | `[{"code": "MANUFACTURER_RECALL", "en": "Manufacturer reca...` | on a page |
| `m23.maintenancePolicy` | Preventive maintenance intervals | `Safe default per safety class` | on a page |
| `maintenance_plan_decision_jobs` | Jobs that approve maintenance plans | `BY_RIGHT` | on a page |
| `planner_horizon_days` | Days ahead that maintenance is planned | `30` | on a page |
| `planner_stale_minutes` | Minutes without a planner run before it is shown as stale | `120` | on a page |
| `commissioning_proof_by_records_office` | The records office confirms the inspection before new equipment is put into service (1 = yes, 0 = no: the technician who records the tests does) | `0` | on a page |
| `repair_proof_by_records_office` | The records office confirms the inspection before a repair is finished, verified or the equipment returns to service (1 = yes, 0 = no: the person who does the step does) | `0` | on a page |
| `service_document_kinds` | Service document types | `[{"code": "SUPPLIER_REPORT", "en": "Supplier report", "fr...` | on a page |
| `maintenance_plan_needs_second_person` | A maintenance plan or interval is approved by another person than the one who wrote it (1 = yes, 0 = no: the same person may) | `1` | on a page |
| `planned_work_needs_second_person` | Planned maintenance is closed by another person than the one who started or did the work (1 = yes, 0 = no: the same person may) | `1` | on a page |
| `safety_hold_needs_second_person` | A safety hold on equipment is released by another person than the one who placed it (1 = yes, 0 = no: the same person may) | `1` | on a page |
| `repair_check_needs_second_person` | A repair is verified by another person than the one who did or opened it (1 = yes, 0 = no: the same person may) | `1` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: operations-core. Contract: 1 file, 26 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (13, in the database of operations-core, schema `medicuria_operations`): `maintenance_*`, `pm_*`.
- Sends: own outbox, only counted by analytics-feed.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Shares one service with stores (M22), procurement (M21) and devices (M36).
- The records office can confirm an inspection when that setting is on.

## Done when

- [ ] The technician registers a machine, records its first tests, and it is put into service.
- [ ] A nurse reports a fault on a computer, and it stands in the technician's work orders.
- [ ] A machine marked unsafe is shown as blocked and cannot return to service without a passed inspection.
- [ ] The technician records work, parts and cost; another person checks the repair before the machine is used again.
- [ ] A maintenance plan shows its next date, and late work is shown as late.
- [ ] The equipment list is printed and readable.
- [ ] A cashier who opens the maintenance pages is refused.
- [ ] The same work is done once in French, and the technician's part once on a phone.

## Not built or not proven

- **Parts of a repair and the stores: written, not checked** (2 January 2027). A part on a work order asks the stores for it, or leaves the stock of the maintenance department (see [stores](stores.md)); the list of parts shows the number and state of that request. Before, that list showed empty cells.
- The hospital must enter its equipment and maintenance plans.
- Launch test repair of 28 December 2026 (EQ1), written and not yet checked on the demo: a fault without a registered machine on the web form "Report a fault". The service already kept such faults (facility requests); no table changed.
- "Report a fault" is offered to the jobs that hold `m23:create` (nurses, ward managers, maintenance). Giving it to every job is a change of the job rights, not done.
- A fault reported with "Report a fault" on the phone goes to the incident list, not to the technician. The phone says so. Tell the technician yourself.
- Parts written on a repair do not lower the stock of the stores. The technician asks the stores for parts with a normal stock request.
- Automatic tests use invented data; they are not hospital approval.

## For developers

| Item | Values |
|---|---|
| Module ID | M23 |
| File stem | assets-and-maintenance |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-m23-maintenance-v1.yaml` |
