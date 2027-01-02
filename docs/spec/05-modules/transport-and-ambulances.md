# Transport and ambulances

**Stage: 1 Written.** A ward or reception asks for a vehicle, the transport officer assigns and sends it, and the crew records arrival and handover, all on a computer.  
**Next step to the following stage:** show the trips sent from the computer pages on the driver's phone.  
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** after the first week.

All modules: [module table](README.md).

## What it is for

Handles transport and ambulance requests, assigns vehicles and drivers, tracks trips and records handover.

## Who uses it

- Transport officers and drivers. Doctors, nurses, triage nurses, midwives and reception ask for trips and see only their own requests.
- Jobs with its pages in their menu: Driver / ambulance crew, Transport officer.
- The hospital director and the acting director read the registers of this module from their page **All registers**. Steps they have no right to are not offered.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- A ward or reception asks for a trip. An emergency alerts the transport team at once. A request that does not say "no emergency" counts as one.
- The transport officer gives a vehicle and a crew, and sends it. The trip then opens by itself on the page Trips and handover.
- One vehicle has one open trip. A vehicle still out, whichever page sent it, is refused until that trip is handed over. This is never a setting. A crew that is still out is not checked: the transport officer looks at the open trips first.
- The dispatch board shows the trips of both kinds with their vehicle. A trip sent from Dispatch assignment is finished on Trips and handover.
- A planned trip leaves once the patient has paid (`trips_wait_for_payment`, on). Emergencies never wait.
- The driver records departure, arrival and handover.
- `transport_handover_check` asks for the consent of the patient and the acceptance of the receiving hospital. Only the trips of the earlier dispatch board follow it; the page Trips and handover does not yet.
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

12 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `escalated_delay_second_person` | A second person resolves an escalated delay (1 = yes, 0 = no) | `0` | on a page |
| `exception_kinds` | Trip exception types | `[{"code": "DELAY", "en": "Delay", "fr": "Retard"}, {"code...` | on a page |
| `position_max_age_minutes` | Oldest vehicle position accepted from the tracker, in minutes | `1440` | on a page |
| `position_stale_minutes` | Minutes before a vehicle position is shown as stale | `15` | on a page |
| `refuse_unfit_vehicle` | Refuse to dispatch a vehicle out of service or with an unfixed fault (1 = yes, 0 = no) | `1` | on a page |
| `register_single_person_allowed` | Let one person take the second-person steps of the drawn transport registers | `0` | on a page |
| `transport_exception_decision_jobs` | Jobs that settle a problem during a trip | `BY_RIGHT` | on a page |
| `transport_handover_check` | A patient is handed over only with their consent and the receiving hospital's acceptance (1 = yes, 0 = no) | `0` | on a page |
| `vehicle_check_before_dispatch` | Vehicle check needed before dispatch (1 = yes, 0 = no) | `0` | on a page |
| `vehicle_check_valid_hours` | Hours a signed vehicle check stays valid for dispatch | `24` | on a page |
| `emergency_leaves_with_reason` | In an emergency, a vehicle that is not fit may leave with a written reason (1 = yes, 0 = no: it never leaves) | `1` | on a page |
| `trip_cost_needs_second_person` | The cost of a trip is approved by another person than the one who recorded it (1 = yes, 0 = no: the same person may) | `1` | on a page |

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

## Done when

- [ ] A nurse asks for an ambulance; an emergency rings at the transport desk at once.
- [ ] The transport officer assigns vehicle and crew and sends it; nothing is typed twice.
- [ ] The driver sees this trip on the phone and records arrival and handover there, with the name of the person who received the patient.
- [ ] A planned trip that is not paid does not leave; an emergency leaves without payment.
- [ ] A vehicle out of service or with an open fault does not leave, except in an emergency with a written reason.
- [ ] The trip is printed and readable.
- [ ] A nurse sees only the requests they made, and a cashier is refused.
- [ ] The same work is done once in French.

## Not built or not proven

- There are two kinds of trips: those of the pages Transport requests, Dispatch assignment and Trips and handover, and those of the earlier dispatch board. The driver's phone and the vehicle use report read only the second kind.
- One open trip for one vehicle, and the trips of the pages on the dispatch board (V1994), are written and not yet checked with a real database or on the demo. A trip typed without the number of an assignment names no vehicle, so nothing can be compared.
- A trip of the pages cannot be cancelled.
- No vehicle tracker is connected.
- The crew is written by hand; it is not chosen from the staff records.
- The hospital must enter its vehicles.
- Automatic tests use invented data; they are not hospital approval.

## For developers

| Item | Values |
|---|---|
| Module ID | M25 |
| File stem | transport-and-ambulances |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-operations-m25-fleet-v1.yaml`, `medicuria-operations-m25-registers-v1.yaml`, `medicuria-operations-m25-transport-v1.json` |
