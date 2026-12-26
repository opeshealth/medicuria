# Transport and ambulances

**State on 24 December 2026:** built; not accepted. All modules: [module table](README.md).

## What it is for

Handles transport and ambulance requests, assigns vehicles and drivers, tracks trips and records handover.

## Who uses it

- Transport officers and drivers. Wards, reception and the emergency room ask for trips.
- Jobs with its pages in their menu: Driver / ambulance crew, Transport officer.
- The hospital director and the acting director read the registers of this module from their page **All registers**. Steps they have no right to are not offered.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- A ward or reception asks for a trip. An urgent one is marked.
- The transport officer gives a vehicle and a driver, and sends it.
- A planned trip leaves once the patient has paid (`trips_wait_for_payment`, on). Emergencies never wait.
- The driver records departure, arrival and handover.
- An old vehicle position is shown as old.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Transport dispatch board | `/workforce/transport/transport-dispatch-board` | Requests, urgency, vehicles, crew, availability and position timestamp | Assign transport |
| Transport request | `/workforce/transport/transport-request` | Patient, pickup, destination, clinical needs, time and requester | Submit transport request |
| Dispatch assignment | `/workforce/transport/dispatch-assignment` | Vehicle, crew, route, equipment checks and receiving site | Dispatch assigned vehicle |
| Transport execution and handover | `/workforce/transport/transport-execution-and-handover` | Departure, arrival, events, care notes, receiver and acknowledgement | Complete handover |
| Transport history and exceptions | `/workforce/transport/transport-history-and-exceptions` | Trip timeline, delays, cancellations, vehicle issues and escalations | Record exception resolution |

Other pages in the menus: Transport requests, Dispatch board, Trips and handover, Delays and exceptions, Fleet, Trip costs, Reports, Vehicle checks.

## Settings

9 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `escalated_delay_second_person` | A second person resolves an escalated delay (1 = yes, 0 = no) | `0` | on a page |
| `exception_kinds` | Trip exception types | `[{"code": "DELAY", "en": "Delay", "fr": "Retard"}, {"code...` | on a page |
| `position_max_age_minutes` | Oldest vehicle position accepted from the tracker, in minutes | `1440` | on a page |
| `position_stale_minutes` | Minutes before a vehicle position is shown as stale | `15` | on a page |
| `refuse_unfit_vehicle` | Refuse to dispatch a vehicle out of service or with an unfixed fault (1 = yes, 0 = no) | `1` | on a page |
| `register_single_person_allowed` | Let one person take the second-person steps of the drawn transport registers | `0` | on a page |
| `transport_handover_check` | A patient is handed over only with their consent and the receiving hospital's acceptance (1 = yes, 0 = no) | `0` | on a page |
| `vehicle_check_before_dispatch` | Vehicle check needed before dispatch (1 = yes, 0 = no) | `0` | on a page |
| `vehicle_check_valid_hours` | Hours a signed vehicle check stays valid for dispatch | `24` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: operations-core. Contract: 3 files, 27 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (17, in the database of operations-core, schema `medicuria_operations`): `transport_*`, `vehicle_*`.
- Sends: own outbox, only counted by analytics-feed.
- Receives: transport cases from M16.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Billing (M19) says whether the trip is paid.
- The driver's reference points to staff records (M24).

## Not built or not proven

- No vehicle tracker is connected.
- It was not checked that the list of drivers follows staff records by itself.
- The hospital must enter its vehicles.
- None of the 40 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

## Traceability

| Item | Values |
|---|---|
| Module ID | M25 |
| File stem | transport-and-ambulances |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-operations-m25-fleet-v1.yaml`, `medicuria-operations-m25-registers-v1.yaml`, `medicuria-operations-m25-transport-v1.json` |
| Screens | M25-S01, M25-S02, M25-S03, M25-S04, M25-S05 |
| Requirement IDs (`registers/acceptance/specifications/transport-and-ambulances.json`) | M25-SPEC-LIFECYCLE, M25-UX-PERSONAS, M25-UX-WORKFLOW, M25-S01-FIELDS, M25-S01-ACTION, M25-S02-FIELDS, M25-S02-ACTION, M25-S03-FIELDS, M25-S03-ACTION, M25-S04-FIELDS, M25-S04-ACTION, M25-S05-FIELDS, M25-S05-ACTION, M25-UX01, M25-UX02, M25-UX03, M25-UX04, M25-UX05, M25-UX06, M25-UX07, M25-UX08, M25-UX09, M25-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/transport-and-ambulances.json`) | M25-LIFECYCLE, M25-GATE-FUNCTIONAL, M25-GATE-API, M25-GATE-DATABASE, M25-GATE-WEB, M25-GATE-NATIVE, M25-GATE-SECURITY, M25-GATE-RELIABILITY, M25-GATE-INTEGRATION, M25-GATE-REPORTS, M25-GATE-OPERATIONS, M25-GATE-CLINICAL |
