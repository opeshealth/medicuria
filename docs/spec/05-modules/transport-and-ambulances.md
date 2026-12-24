# Transport and ambulances

**State:** Built; not accepted. Checked against the code on 23 December 2026. All modules: [module table](README.md).

## Purpose

Handles transport and ambulance requests, assigns vehicles and drivers, tracks trips and records handover.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Driver / ambulance crew, Transport officer.
- The department-head tick adds this module's approval powers for: Transport officer.
- Users named in the source architecture: Dispatcher; ambulance team.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Transport dispatch board | `/workforce/transport/transport-dispatch-board` | Requests, urgency, vehicles, crew, availability and position timestamp | Assign transport |
| Transport request | `/workforce/transport/transport-request` | Patient, pickup, destination, clinical needs, time and requester | Submit transport request |
| Dispatch assignment | `/workforce/transport/dispatch-assignment` | Vehicle, crew, route, equipment checks and receiving site | Dispatch assigned vehicle |
| Transport execution and handover | `/workforce/transport/transport-execution-and-handover` | Departure, arrival, events, care notes, receiver and acknowledgement | Complete handover |
| Transport history and exceptions | `/workforce/transport/transport-history-and-exceptions` | Trip timeline, delays, cancellations, vehicle issues and escalations | Record exception resolution |

## Main workflows

- Life cycle: requested → assigned → dispatched → arrived → completed; cancellation/escalation; handover record.
- Request, assign, dispatch, travel, receive and close; transport tracking must expose stale location.
- A stale vehicle position is shown as stale.

## Settings

Made from the settings register on 23 December 2026 (8 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `exception_kinds` | Trip exception types | `[{"code": "DELAY", "en": "Delay", "fr": "Retard"}, {"code...` | Yes |
| `position_max_age_minutes` | Oldest vehicle position accepted from the tracker, in minutes | `1440` | Yes |
| `position_stale_minutes` | Minutes before a vehicle position is shown as stale | `15` | Yes |
| `refuse_unfit_vehicle` | Refuse to dispatch a vehicle out of service or with an unfixed fault (1 = yes, 0 = no) | `1` | Yes |
| `register_single_person_allowed` | Let one person take the second-person steps of the drawn transport registers | `0` | Yes |
| `transport_handover_check` | A patient is handed over only with their consent and the receiving hospital's acceptance (1 = yes, 0 = no) | `0` | Yes |
| `vehicle_check_before_dispatch` | Vehicle check needed before dispatch (1 = yes, 0 = no) | `0` | Yes |
| `vehicle_check_valid_hours` | Hours a signed vehicle check stays valid for dispatch | `24` | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
|---|---|---|---|---|
| A trip exception resolved by a second person | `workflowRules.transport.exception_second_person` | Off | hardcoded | Shortest real path. |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: operations-core. Contract: 3 files, 26 operations, 13 with a described answer.
- Acceptance: 0 of 40 items in `registers/acceptance/modules/transport-and-ambulances.json` are verified. Engineering accepted: no.

## Known gaps (noted on 13 December, not all checked again)

- No driver picker source (drivers list missing in Human resources).

## Open decisions for the owner

None recorded.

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
