# Appointments and scheduling

**State:** Partly built. Checked against `main` 7a4c9c82a on 13 December 2026.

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

Registered today in `registers/facility-settings.json` and `registers/facility-settings.d/`:

| Setting key | Meaning | Default |
|---|---|---|
| `m02.facilityTimeZone` | Facility time zone | none (entered at installation) |
| `m02.staffResourceMap` | Staff to bookable resource | `{}` |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Partly built. scheduling-core (about 2,100 lines) plus a quarantined copy inside clinical-core (about 1,500 lines, fenced by CI), 17 migrations, one contract.
- Acceptance: 0 of 42 items in `registers/acceptance/modules/appointments-and-scheduling.json` are verified. Engineering accepted: no.

## Known gaps

- The facility time-zone reader is copied into seven services that poll scheduling; the plan replaces this with a "facility settings changed" event.
- The dead scheduling copy in clinical-core is to be deleted once nothing reads it.
- Only 3 of 33 contract operations describe their success response.

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M02 |
| File stem | appointments-and-scheduling |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | medicuria-appointments-quarantine.yaml, medicuria-m02-scheduling-v1.yaml |
| Screens | M02-S01, M02-S02, M02-S03, M02-S04, M02-S05 |
| Requirement IDs (`registers/acceptance/specifications/appointments-and-scheduling.json`) | M02-SPEC-LIFECYCLE, M02-UX-PERSONAS, M02-UX-WORKFLOW, M02-S01-FIELDS, M02-S01-ACTION, M02-S02-FIELDS, M02-S02-ACTION, M02-S03-FIELDS, M02-S03-ACTION, M02-S04-FIELDS, M02-S04-ACTION, M02-S05-FIELDS, M02-S05-ACTION, M02-FLOW-W02, M02-PRINT-P02, M02-UX01, M02-UX02, M02-UX03, M02-UX04, M02-UX05, M02-UX06, M02-UX07, M02-UX08, M02-UX09, M02-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-W02, PLATFORM-P02 |
| Other acceptance items (`registers/acceptance/modules/appointments-and-scheduling.json`) | M02-LIFECYCLE, M02-GATE-FUNCTIONAL, M02-GATE-API, M02-GATE-DATABASE, M02-GATE-WEB, M02-GATE-NATIVE, M02-GATE-SECURITY, M02-GATE-RELIABILITY, M02-GATE-INTEGRATION, M02-GATE-REPORTS, M02-GATE-OPERATIONS, M02-GATE-CLINICAL |
