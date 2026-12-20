# Reception: how the work flows

**Source:** the working rules inside the approved drawing `docs/drawings/4-reception.html` (lines 2905 to 3270), read on 20 December 2026, and the code merged in pull request 688. **Status:** the drawing decides; the last column says what is built. Built means the code is written and compiled. It has not been tested, by the owner's order.

## Who and why

One role, the receptionist. The job: know who arrived, confirm who they are, send them to pay or to the queue, call them to the right door, and keep appointments and records in order. Reception sees contact and identity details only, never clinical notes.

## The arrival, from door to consultation

| Step | Who acts | What happens | Next step | Handed to |
|---|---|---|---|---|
| 1. Arrive | Patient by QR code, reception by walk-in, or an appointment marked Arrived | A number such as G-012 is given, with name, service and reason | To confirm | Reception |
| 2. Confirm identity | Reception | The arrival is linked to a record found by name or phone, or a new patient is registered | Payment choice | |
| 3. Choose payment | Reception | Send to cashier | At cashier | Cashier |
| | | Insurance card checked | Waiting | Triage queue |
| | | Emergency: pay later (emergency visit and a reason needed) | Waiting | Triage queue |
| 4. Pay | Cashier | Payment recorded | Waiting | Triage queue |
| 5. Call | Reception | The number and door show on the waiting room screen. The person called before at the same door becomes Seen | Called | Waiting room |
| 6. Gone in | Reception | The person enters | Seen | Nurse or doctor |
| Any time | Reception | Remove, with a reason, or Patient left | Removed | |

**Rules from the drawing**
- Nobody joins the queue before their identity is confirmed.
- A closed service refuses new people: "That service is closed today".
- One active arrival per patient per day: "Already checked in today".
- Pay later needs an emergency visit and a written reason.

**Built differently, on purpose**
- "Cashier confirmed" is drawn as a reception button. It turns green when the cashier takes the payment. Reception cannot declare a payment.
- An emergency keeps a red mark. It is a setting, shown by default.

## Register a patient

1. Family name, given names, how the date of birth is known, sex, language and consent are needed.
2. Known date as day/month/year. Age only: 0 to 130. Otherwise Unknown.
3. If a record has the same name or phone, it is shown and reception must say it is not the same person.
4. The record is saved as Provisional, without a Health ID. The Health ID comes from OHN and is only linked.
5. Reception continues at Confirm identity for that arrival.

Two records of one person: reception asks for a merge and the records office decides. Built: evidence is asked for as well.

## Appointments

| From | Action | To |
|---|---|---|
| Requested | Confirm | Confirmed |
| Requested or Confirmed | Arrived | Arrived, and an arrival is created |
| Requested or Confirmed | Move, with a reason | same state, new time |
| Requested or Confirmed | Did not come | Missed |
| Requested or Confirmed | Cancel, with a reason | Cancelled |
| Arrived | Complete | Completed |
| any open one | Reminder by phone | recorded with the time |

- **Waiting list:** Waiting, then Offered a time until a date, then Booked, Expired or Cancelled. An offer cannot take a time already booked.
- **Clinic slots:** Open or Blocked. Reception may publish them (setting, on by default).

## Check-in points

Five steps: names in both languages, location, doctor and nurse, questions, review. Saving creates the point and its own QR code; then print the wall poster and the door card. A point can be closed and opened again.

**Patient phone:** no account. Name and reason are needed, phone is optional. The patient gets a number and later sees the door.
**Waiting room screen:** numbers and doors only. No names, no reasons. Spoken in English or French.

## Department work

| Page | Flow |
|---|---|
| Tasks | To do, Doing, Done, and back to To do when reopened. Built: never a patient care task |
| Handover | Write a note, the next shift marks it Read |
| Incidents | Kind, severity and what happened, then sent |
| Messages | To a colleague or the records office. Opening marks it read |
| My workday | Five steps of the day, each marked done |
| Stock requests | Draft, submit, approved by others, issued, received by reception |

## Printed sheets

Queue ticket, arrivals register, queue list, today's appointments, appointment slip, patient card, registration form, check-in poster, door card, handover sheet, incident report, daily report. Each has a preview, paper size, language, print and export.

## Who reception depends on

| Gives to | Gets from |
|---|---|
| Cashier: people to pay | Cashier: payment recorded |
| Nurse: people waiting, in order | Scheduler: clinic slots |
| Records office: merge requests | OHN: Health ID |
| Stock office: requests | Stock office: goods to receive |

## Settings an administrator must choose

Department and usual kind for Reception's tasks, who receives messages to the records office, which clinic service goes to which check-in point, hosted or on-premises server, and the standard identity document codes (two people).

## Not built yet

- Text message reminders: no SMS service is connected. A phone reminder can be recorded.
