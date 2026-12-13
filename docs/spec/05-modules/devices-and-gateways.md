# Devices and gateways

**State:** Gated by Issue #71; switched on by the owner on 11 December. Checked against `main` 7a4c9c82a on 13 December 2026.

## Purpose

Enrols analysers, monitors and bedside devices, maps them to patients and checks clock quality before data reaches the chart.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Biomedical and facilities technician.
- The department-head tick adds this module's approval powers for: Biomedical and facilities technician.
- Users named in the source architecture: Biomedical integrator; device operator.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Device and gateway fleet | `/workforce/devices/device-and-gateway-fleet` | Device ID, location, status, connectivity, firmware and last seen | Open device |
| Device enrolment and mapping | `/workforce/devices/device-enrolment-and-mapping` | Identity, protocol, approved model, field mapping, units and credentials | Submit device enrolment |
| Patient device association | `/workforce/devices/patient-device-association` | Patient identifiers, device, location, association start and end, verifier | Confirm association |
| Device data review and quarantine | `/workforce/devices/device-data-review-and-quarantine` | Raw reference, normalized value, units, clock quality, association and errors | Release validated observation |
| Gateway diagnostics | `/workforce/devices/gateway-diagnostics` | Connection, queue, last delivery, clock drift, retry and error history | Run authorized diagnostic |

## Main workflows

- Life cycle: enrolled → mapped → active → quarantined/retired; patient-device association and clock quality.
- Enroll, map, associate patient, validate feeds; identity or clock ambiguity quarantines data before clinical use.
- Identity or clock doubt quarantines device data before clinical use.

## Settings

Registered today in `registers/facility-settings.json` and `registers/facility-settings.d/`:

| Setting key | Meaning | Default |
|---|---|---|
| `m36.facilityPolicy` | Device clock and heartbeat limits | none (entered at installation) |

Blockers and two-person rules found in the code, with the proposed setting (full list in [04-configuration.md](../04-configuration.md)):

| Rule | Setting | Default | Today | Reason |
|---|---|---|---|---|
| A result taken from a device reviewed by someone other than the ingester | `workflowRules.devices.result_review_second_person` | On | hardcoded | Device results reach the chart. |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Hazards this module helps control (architecture hazard register): Wrong patient/action.
- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Gated by Issue #71; switched on by the owner on 11 December. operations-core devices (about 990 lines), 2 migrations, no contract (30 routes).
- Acceptance: 0 of 42 items in `registers/acceptance/modules/devices-and-gateways.json` are verified. Engineering accepted: no.
- Issue #71: gated. The owner switched it on on 11 December; the independent review is still outstanding. It runs only with the enable flag and a real authorisation reference (see Traceability).

## Known gaps

- No OpenAPI contract.
- No real device registry or proofs (Issue #71 input).

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M36 |
| File stem | devices-and-gateways |
| Issue #71 gate | `MEDICURIA_M36_ENABLED` and `MEDICURIA_M36_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | none |
| Screens | M36-S01, M36-S02, M36-S03, M36-S04, M36-S05 |
| Requirement IDs (`registers/acceptance/specifications/devices-and-gateways.json`) | M36-SPEC-LIFECYCLE, M36-UX-PERSONAS, M36-UX-WORKFLOW, M36-S01-FIELDS, M36-S01-ACTION, M36-S02-FIELDS, M36-S02-ACTION, M36-S03-FIELDS, M36-S03-ACTION, M36-S04-FIELDS, M36-S04-ACTION, M36-S05-FIELDS, M36-S05-ACTION, M36-SAFETY-H01, M36-UX01, M36-UX02, M36-UX03, M36-UX04, M36-UX05, M36-UX06, M36-UX07, M36-UX08, M36-UX09, M36-UX10, M36-ARCH-001 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/devices-and-gateways.json`) | M36-LIFECYCLE, M36-GATE-FUNCTIONAL, M36-GATE-API, M36-GATE-DATABASE, M36-GATE-WEB, M36-GATE-NATIVE, M36-GATE-SECURITY, M36-GATE-RELIABILITY, M36-GATE-INTEGRATION, M36-GATE-REPORTS, M36-GATE-OPERATIONS, M36-GATE-CLINICAL |
