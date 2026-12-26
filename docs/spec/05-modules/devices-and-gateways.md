# Devices and gateways

**State on 24 December 2026:** built, runs only when the Issue #71 gate is set (see [quality and release](../06-quality-and-release.md)); not accepted. All modules: [module table](README.md).

## What it is for

Enrols analysers, monitors and bedside devices, maps them to patients and checks their clock before data reaches the chart.

## Who uses it

- The biomedical technician, IT administrator, finance manager and hospital director.
- Jobs with its pages in their menu: Biomedical and facilities technician, Finance manager, Hospital director, IT administrator.
- The hospital director and the acting director read the registers of this module from their page **All registers**. Steps they have no right to are not offered.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- A device or gateway is added with its own key and mapped to the hospital's codes.
- It is linked to a patient for a time.
- A reading with a doubtful patient or clock is put aside for review.
- Diagnostics show the last contact and faults. A device can be stopped or retired.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Device and gateway fleet | `/workforce/devices/device-and-gateway-fleet` | Device ID, location, status, connectivity, firmware and last seen | Open device |
| Device enrolment and mapping | `/workforce/devices/device-enrolment-and-mapping` | Identity, protocol, approved model, field mapping, units and credentials | Submit device enrolment |
| Patient device association | `/workforce/devices/patient-device-association` | Patient identifiers, device, location, association start and end, verifier | Confirm association |
| Device data review and quarantine | `/workforce/devices/device-data-review-and-quarantine` | Raw reference, normalized value, units, clock quality, association and errors | Release validated observation |
| Gateway diagnostics | `/workforce/devices/gateway-diagnostics` | Connection, queue, last delivery, clock drift, retry and error history | Run authorized diagnostic |

## Settings

One setting, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m36.facilityPolicy` | Device clock and heartbeat limits | none (the hospital enters it) | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: operations-core. No contract file.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (13, in the database of operations-core, schema `medicuria_operations`): `m36_*`.
- Sends: `m36.reading.accepted` and others, own outbox, only counted by analytics-feed.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Readings are meant for vital signs (M06) and laboratory (M11).
- The equipment itself is in M23.

## Not built or not proven

- No real machine has been tried.
- There is no contract file for this module.
- The hold of an unchecked device reading is not complete: see [observations and vitals](observations-and-vitals.md).
- None of the 42 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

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
