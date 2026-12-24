# 19. Appointments and follow-ups

**Who:** receptionist, medical records officer, doctor. The patient may ask in the patient app or portal.

```mermaid
flowchart TD
  A[Doctor's free times are published] --> B[Appointment booked]
  C[Patient asks for a time] --> B
  D[Doctor asks for a follow-up] --> B
  B --> E{On the day}
  E -->|Comes| F[Arrival and ticket]
  E -->|Moves| B
  E -->|Does not come| G[Marked as not come]
```

## Steps

1. **Doctor and room availability**, `/workforce/scheduling/doctor-and-room-availability` (in "All my pages"): publish the free times.
2. **Appointments**, `/workforce?desk=appointments`: reception books, moves or cancels.
3. The doctor sees them on **Appointments**, `/workforce/appointments/appointment-calendar`.
4. A follow-up asked by the doctor is on **Follow-ups**, `/workforce/appointments/waitlist-and-rescheduling`. **Waiting list and moves**, `/workforce/scheduling/waiting-list-and-moves`, holds patients who wait for a time.
5. On the day, reception records the arrival from the appointment. See [Queue and triage](02-queue-and-triage.md).

## What the system does by itself

- Refuses two appointments in the same place of the same time.
- Shows the appointments of the day at reception.
- Cancels coming appointments when a patient dies.

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| No free time | Publish more times, or put the patient on the waiting list. |
| The patient is recorded as deceased | No booking is possible. If it is a mistake, the records office corrects it. |

## Settings

| Setting | Default |
| --- | --- |
| `m02.reception.mayPublishSlots` | on |
| `m02.doctor.mayManageAppointments` | 1 (yes) |
| `m18.patientAppointmentRequests` | on |
| `m03.consultation.followUpDays` | 15 |

## Not built

- Reminders by SMS. No SMS provider is connected.

## For developers

`services/scheduling-core`, `apps/web/components/scheduling`.
