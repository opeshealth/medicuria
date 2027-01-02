# Appointments and scheduling

**Stage: 2 Built.** Reception can publish free times, book, confirm, move or cancel an appointment, print the slip, and on the day mark the patient as arrived and give a queue number.
**Next step to the following stage:** an automatic test with a real PostgreSQL database for the step from an arrived appointment to its queue number.
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** after the first week. Patients who come without an appointment do not need it.

Step by step: [workflow page](../../workflows/19-appointments-and-follow-ups.md). All modules: [module table](README.md).

## What it is for

Books appointments against clinics, staff and rooms, records arrival, and holds the hospital's time zone that other modules read.

## Who uses it

- Reception and the clinics book and move appointments. Doctors and nurses see their lists.
- Jobs with its pages in their menu: Doctor, Medical records officer, Nurse, Pharmacist, Receptionist, Specialist doctor.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- Choose the clinic, doctor or room, then a free time. A double booking is refused.
- **A clinic is published in one entry.** Reception or the scheduler gives the service, the date, from, to and the length of each visit; the service cuts the time into visits, one patient each (a four-hour clinic of 15-minute visits is 16 times). A rest shorter than one visit is left out. A time already published is skipped, so a clinic entered twice makes nothing twice. The same holds for a weekly rule. "One visit for the whole time" keeps one slot.
- **The booking form shows the day.** For the chosen service and date it offers the free times, says how many there are and which times are already booked. On a day without a free time it names the next free day within 31 days and goes there on one press. Two bookings of one time are refused by the database.
- The identity proof made by the registrar is accepted for a booking.
- An appointment is confirmed before the patient can be marked as arrived. Reception then gives a queue number for the day.
- The patient arrives, is seen, and the appointment is closed. A cancellation or a missed appointment keeps its reason.
- Full clinics use the waiting list. The doctor's follow-up request becomes a booking.
- The consultation record shows the patient's follow-ups nobody has booked yet, whichever doctor asked for them, the overdue ones first and named as overdue.
- When a shift is taken back, or the doctor is on approved leave, suspended or gone, reception gets one message and the list of booked patients. Nothing is cancelled or moved by itself.
- A recorded death cancels the coming appointments. If the death is corrected, reception gets the lost bookings back as a list to book again.
- Times follow the hospital's time zone; the default is Africa/Douala.
- The calendar reads the free times of its own day on the hospital's clock, and an appointment in a list shows its own time and service (written January 2027, not yet checked on the demo).
- Printed here: appointment/preparation slip.

## Screens

Reception works on **Appointments**, `/workforce?desk=appointments`.

Pages of the module:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Appointment calendar | `/workforce/appointments/appointment-calendar` | Date, clinician, room, service, occupancy and status | Select available slot |
| Appointment booking | `/workforce/appointments/appointment-booking` | Patient, service, resource, time zone, duration, referral, contact preference | Book appointment |
| Appointment detail | `/workforce/appointments/appointment-detail` | Booking, reminders, arrival, resource changes and history | Confirm arrival |
| Waitlist and rescheduling | `/workforce/appointments/waitlist-and-rescheduling` | Priority, preferred dates, offers, expiry, accepted offer | Offer replacement slot |
| Resource availability | `/workforce/appointments/resource-availability` | Working hours, exceptions, capacity, approved overbooking policy | Publish availability |

Also: Doctor and room availability, `/workforce/scheduling/doctor-and-room-availability`; Waiting list and moves, `/workforce/scheduling/waiting-list-and-moves`.

## Settings

4 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m02.doctor.mayManageAppointments` | Doctors may confirm, cancel, mark not come and complete appointments | `1` | on a page |
| `m02.facilityTimeZone` | Facility time zone | `Africa/Douala` | on a page |
| `m02.reception.mayPublishSlots` | Reception may also publish, block and reopen clinic slots | `ON` | on a page |
| `m02.staffResourceMap` | Staff to bookable resource | `{}` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: scheduling-core. The contract files are named under Reference. The quarantine file is an old internal check, not a service in use.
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
- The length of each visit (`visitMinutes` on a slot and on a weekly rule) and the day shown on the booking form are written, not checked: the Java was not compiled or run here, its database tests (`SchedulingVisitSlotsIntegrationTest`) have not run, and nobody has seen the two forms in a browser.
- A doctor is not chosen on a clinic time. The doctor belongs to the service (the staff and service link, or a roster shift from HR); a clinic time for one doctor of a service with several doctors needs a decision on who may write a shift.
- The free times are a list, not a row of buttons, and the date field does not grey out full days. One visit holds one patient: there are no several places in one time.
- The length of a visit is asked on each entry; the browser remembers the last one. A hospital default per service is not a setting yet. A weekly rule does not keep the visit length it was cut with.
- Old scheduling code is still present inside clinical-core. The working service is scheduling-core.
- The follow-up periods shown to the doctor are settings of [triage](triage-and-emergency-intake.md).
- Automatic tests use invented patients; they are not hospital approval.

## Done when

- [ ] A receptionist publishes free times for a clinic, books a patient, reloads the page and sees the booking.
- [ ] A second patient cannot be booked at a time that is taken.
- [ ] The appointment is moved, then another is cancelled with a reason; the old time is free again.
- [ ] The appointment slip is printed with the right patient, day, hour, place and the hospital's own advice.
- [ ] On the day, the patient is marked as arrived, gets one queue number and appears at triage or at the cashier.
- [ ] The doctor sees the day's appointments, and a follow-up the doctor asks for reaches reception.
- [ ] A job without the right cannot book or publish times, also when it opens the address directly.
- [ ] The whole work is done once in French, and the doctor's list once at phone width.

## Reference

| Item | Values |
|---|---|
| Module ID | M02 |
| Contracts (`contracts/openapi/`) | `medicuria-appointments-quarantine.yaml`, `medicuria-m02-follow-ups-v1.yaml`, `medicuria-m02-scheduling-v1.yaml` |
| Screens | M02-S01, M02-S02, M02-S03, M02-S04, M02-S05 |
