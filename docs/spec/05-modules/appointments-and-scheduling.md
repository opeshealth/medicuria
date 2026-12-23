# Appointments and scheduling

**State:** Built; not accepted. Checked against the code on 23 December 2026. How the work goes, step by step: [workflow page](../../workflows/19-appointments-and-follow-ups.md). All modules: [module table](README.md).

## Purpose

Books appointments against clinics, staff and rooms, records arrival, and holds the hospital's time zone that other modules read.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Receptionist.
- The department-head tick adds this module's approval powers for: Receptionist.
- Users named in the source architecture: Scheduler; department coordinator.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Appointment calendar | `/workforce/appointments/appointment-calendar` | Date, clinician, room, service, occupancy and status | Select available slot |
| Appointment booking | `/workforce/appointments/appointment-booking` | Patient, service, resource, time zone, duration, referral, contact preference | Book appointment |
| Appointment detail | `/workforce/appointments/appointment-detail` | Booking, reminders, arrival, resource changes and history | Confirm arrival |
| Waitlist and rescheduling | `/workforce/appointments/waitlist-and-rescheduling` | Priority, preferred dates, offers, expiry, accepted offer | Offer replacement slot |
| Resource availability | `/workforce/appointments/resource-availability` | Working hours, exceptions, capacity, approved overbooking policy | Publish availability |

## Main workflows

- Life cycle: requested → confirmed → arrived → fulfilled; cancellation/no-show branches; no conflicting reservation.
- Search availability, book, confirm, arrive and fulfil; conflicting reservations return alternatives; cancellation and no-show retain reasons.
- A conflicting booking is refused and alternatives are offered; cancellations and no-shows keep a reason.
- The facility time zone is a setting; the default is Africa/Douala.
- Cross-module journey led from here: Scheduled arrival.
- Printed output owned here: appointment/preparation slip.

## Settings

Made from the settings register on 23 December 2026 (4 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `m02.doctor.mayManageAppointments` | Doctors may confirm, cancel, mark not come and complete appointments | `1` | Yes |
| `m02.facilityTimeZone` | Facility time zone | none (entered by the hospital) | Yes |
| `m02.reception.mayPublishSlots` | Reception may also publish, block and reopen clinic slots | `ON` | Yes |
| `m02.staffResourceMap` | Staff to bookable resource | `{}` | Yes |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: scheduling-core. Contract: 3 files, 45 operations, 10 with a described answer.
- Acceptance: 0 of 42 items in `registers/acceptance/modules/appointments-and-scheduling.json` are verified. Engineering accepted: no.

## Known gaps (noted on 13 December, not all checked again)

- The facility time-zone reader is copied into seven services that poll scheduling; the plan replaces this with a "facility settings changed" event.
- The dead scheduling copy in clinical-core is to be deleted once nothing reads it.

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M02 |
| File stem | appointments-and-scheduling |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-appointments-quarantine.yaml`, `medicuria-m02-follow-ups-v1.yaml`, `medicuria-m02-scheduling-v1.yaml` |
| Screens | M02-S01, M02-S02, M02-S03, M02-S04, M02-S05 |
| Requirement IDs (`registers/acceptance/specifications/appointments-and-scheduling.json`) | M02-SPEC-LIFECYCLE, M02-UX-PERSONAS, M02-UX-WORKFLOW, M02-S01-FIELDS, M02-S01-ACTION, M02-S02-FIELDS, M02-S02-ACTION, M02-S03-FIELDS, M02-S03-ACTION, M02-S04-FIELDS, M02-S04-ACTION, M02-S05-FIELDS, M02-S05-ACTION, M02-FLOW-W02, M02-PRINT-P02, M02-UX01, M02-UX02, M02-UX03, M02-UX04, M02-UX05, M02-UX06, M02-UX07, M02-UX08, M02-UX09, M02-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-W02, PLATFORM-P02 |
| Other acceptance items (`registers/acceptance/modules/appointments-and-scheduling.json`) | M02-LIFECYCLE, M02-GATE-FUNCTIONAL, M02-GATE-API, M02-GATE-DATABASE, M02-GATE-WEB, M02-GATE-NATIVE, M02-GATE-SECURITY, M02-GATE-RELIABILITY, M02-GATE-INTEGRATION, M02-GATE-REPORTS, M02-GATE-OPERATIONS, M02-GATE-CLINICAL |
