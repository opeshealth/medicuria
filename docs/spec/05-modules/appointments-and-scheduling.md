# Appointments and scheduling

**State on 24 December 2026:** built; not accepted. Step by step: [workflow page](../../workflows/19-appointments-and-follow-ups.md). All modules: [module table](README.md).

## What it is for

Books appointments against clinics, staff and rooms, records arrival, and holds the hospital's time zone that other modules read.

## Who uses it

- Reception and the clinics book and move appointments. Doctors and nurses see their lists.
- Jobs with its pages in their menu: Doctor, Medical records officer, Nurse, Pharmacist, Receptionist, Specialist doctor.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- Choose the clinic, doctor or room, then a free time. A double booking is refused.
- The identity proof made by the registrar is accepted for a booking.
- The patient arrives, is seen, and the appointment is closed. A cancellation or a missed appointment keeps its reason.
- Full clinics use the waiting list. The doctor's follow-up request becomes a booking.
- When a shift is taken back, or the doctor is on approved leave, suspended or gone, reception gets one message and the list of booked patients. Nothing is cancelled or moved by itself.
- Times follow the hospital's time zone; the default is Africa/Douala.
- Printed here: appointment/preparation slip.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Appointment calendar | `/workforce/appointments/appointment-calendar` | Date, clinician, room, service, occupancy and status | Select available slot |
| Appointment booking | `/workforce/appointments/appointment-booking` | Patient, service, resource, time zone, duration, referral, contact preference | Book appointment |
| Appointment detail | `/workforce/appointments/appointment-detail` | Booking, reminders, arrival, resource changes and history | Confirm arrival |
| Waitlist and rescheduling | `/workforce/appointments/waitlist-and-rescheduling` | Priority, preferred dates, offers, expiry, accepted offer | Offer replacement slot |
| Resource availability | `/workforce/appointments/resource-availability` | Working hours, exceptions, capacity, approved overbooking policy | Publish availability |

Other pages in the menus: Doctor and room availability, Waiting list and moves.

## Settings

4 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m02.doctor.mayManageAppointments` | Doctors may confirm, cancel, mark not come and complete appointments | `1` | on a page |
| `m02.facilityTimeZone` | Facility time zone | none (the hospital enters it) | on a page |
| `m02.reception.mayPublishSlots` | Reception may also publish, block and reopen clinic slots | `ON` | on a page |
| `m02.staffResourceMap` | Staff to bookable resource | `{}` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: scheduling-core. Contract: 3 files, 47 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (26, in the database of scheduling-core, schema `medicuria_schedule`): every table.
- Sends: own outbox, counted by analytics-feed; the patient portal reads its moved and cancelled bookings (`appointments/changes`).
- Receives: revoked proofs and deaths from M01; roster read from M24.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Registration (M01) gives the patient and the identity proof. A cancelled proof or a death reaches scheduling.
- Arrivals go to the triage queue (M03).
- Requests made in the patient portal (M18) are answered here.
- Leads this path across modules: scheduled arrival.

## Not built or not proven

- Reminders by SMS cannot leave the hospital: no SMS provider is connected.
- Old scheduling code is still present inside clinical-core. The working service is scheduling-core.
- None of the 42 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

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
