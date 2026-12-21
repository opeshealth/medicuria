# Laboratory: how the work flows

**Source:** the working rules inside the approved drawing `docs/drawings/6-laboratory.html` (lines 612 to 905 and 1059 to 1153), the form list in `6-laboratory.INTEGRATION.md`, and the code in the working folder, read on 20 December 2026. **Status:** the drawing decides. "Built" means the code is written. Read, not tested.

## Who and why

Two roles, the lab technician and the lab supervisor. The job: take the doctor's request, collect and receive the right sample from the right patient, find the result, have a second person check it, and get it to the doctor. A dangerous result is told to a person, not only sent.

The supervisor has everything the technician has, and also the Settings page. Only the supervisor assigns tasks, sets shifts, sends the week for approval, proposes catalog changes and adds an outside laboratory. A hospital setting says who may validate and release: supervisor and technicians, or the supervisor only.

## The sample, from request to doctor

| Step | Who acts | What happens | Next state | Handed to |
|---|---|---|---|---|
| 1. Request | Doctor, or the laboratory for a walk-in or paper request | Patient, tests, priority (Routine, Urgent, STAT) and sample type | Requested | Laboratory |
| 2. Accept | Laboratory | Requester, unit, reason and payment are shown | To collect | Whoever collects |
| | | Or Return to doctor | Back with the doctor | Doctor |
| 3. Collect | Laboratory, or the nurse on the ward | Two identity checks, sample type, container, time, label printed, specimen number read from the label | Collected | A second person at the bench |
| | | Or Call patient, No answer, Cancel order with a reason | To collect, or Cancelled | Patient |
| 4. Receive | A second person | Label matches, enough volume, no clot or haemolysis | Received | Bench worklist |
| | | Or Reject with a reason and note | Rejected, to be collected again | Collector and doctor |
| 5. Enter result | Technician | A value for each test, analyzer, type (number, text, not done), method, time measured | Entered | A second person |
| 6. Validate | A second person | Verify one, or all entered results | Validated | Release |
| | | Or Return for re-entry | Received | Technician |
| 7. Release | Person allowed to release | Release to doctor | Released | Doctor. The patient sees it when the hospital allows it |

**In the code** the states are REQUESTED, ACCEPTED, COLLECTED, RECEIVED, PROCESSED, VERIFIED, plus RECOLLECT_REQUIRED and CANCELLED. "Released" is a report added to a VERIFIED order, not a state of the order.

**Lists.** Samples: All, New requests, To collect, To receive, Received. Worklist: All, To enter, To validate, STAT and urgent; STAT comes first. Results: To validate, To release, Released, Critical. The scan button finds a sample by its number on any page.

**Rules from the drawing**
- Tick at least two identity checks before collecting.
- Someone other than the collector receives. Someone other than the person who entered a result validates it.
- Urgent and STAT are never held for payment.
- A rejected sample goes back to "Collect again" and the doctor is told.
- A released report is never overwritten. The first is kept and the new one is marked Corrected.
- A failed control stops patient results on that analyzer until a repeat passes.

## Critical result

A value beyond the approved critical limit is told to the requesting doctor.

| Step | Who acts | What happens |
|---|---|---|
| 1 | Laboratory | "Call doctor": who was reached, how (telephone, pager, in person, secure message), and what happened (reached, no answer, message left, wrong contact) |
| 2 | Laboratory | Record attempt. The result stays open |
| 3 | Laboratory | The clinician read the result back correctly, then Record acknowledgement |
| 4 | System or laboratory | Not acknowledged in time: escalated, by default after 30 minutes, to the department head |

Built: the alert is created when the result is verified, before release. The service accepts the acknowledgement only from the ordering doctor until the alert has escalated, and needs the read-back.

## Correct a released report

1. Choose Correct. Give the new result and the reason: wrong value typed, repeated analysis, or wrong patient sample.
2. The correction waits for validation by a second person.
3. The new version is released as Corrected and the doctor is told.

Built: step 1 only, on the laboratory's own pages. See "Hand-offs that stop".

## Analyser results

| State | Action | Next state |
|---|---|---|
| New | Accept into the result, with a comment; if critical, the name of the person told | Accepted, then it waits for validation by another person |
| New or Unmatched | Reject, with a reason: instrument flag, wrong sample, failed quality control, duplicate message | Rejected |
| New or Unmatched | Run again | Rejected, and a rerun is asked |
| Unmatched | Match to a sample, saying how it was checked | New |

The page also has a connection log and a printed list. Built: Accept records the result as verified at once, so the one reviewer is the only human check. Run again records a return with a note. The matching form cannot save, and the log is not connected.

## Tests sent to outside laboratories

| From | Action | To |
|---|---|---|
| none | New send-out: patient, test, laboratory, reason, date expected; price told to the patient is optional | To send |
| To send | Hand to courier: name, temperature, number of tubes | Sent |
| Sent | Record the result: text, their report number, scan of the report | Result received |
| Result received | Review and attach: only when the report matches the patient and the request | Reviewed |
| To send or Sent | Cancel, with a reason | Cancelled |

- Reasons: not done on site, analyzer out of service, confirmation, doctor asked.
- A new outside laboratory waits for approval before use. Built: approval by a second person, and "Stop using".
- Built: the send-out is made from an existing order. The scan cannot be saved, and the date and report number may be left empty.

## Awaited results follow-up

Each ordered test stays here until its report arrives: On time, Late, or No due date.

- **Set due date:** date and time. Built: the approved policy reference is needed too.
- **Record follow-up:** laboratory contacted, no answer, or escalated.
- **Hand over:** offered to another clinician. It takes effect when they accept. Built: with a list "Offered to me", Accept and Decline.

This list belongs to the clinician who ordered. The service asks for the right to order tests.

## Department work

| Page | Flow |
|---|---|
| Patients | Find a patient, see allergy, today's requests and earlier results |
| Test catalog | Tests, reference ranges, critical limits, rejection reasons, escalation timer. A change is proposed with its source, waits for approval, and another person approves or rejects it. A test can be proposed for retirement |
| Quality control | Record control (level, lot, measured value), chart. Passed, Due or Failed |
| Equipment | Machine log. Report a fault: which machine, what happened, can it still be used. "No" takes it out of service |
| Reagents and inventory | Stock count, Receive delivery, Request from store, Discard with a reason and witness. States: OK, Low, Expiring, Expired |
| Stock requests | Draft, Submitted, Approved, Picking, Issued or Part issued, Received; or Rejected, Cancelled. If less arrives than was issued, give the reason |
| Reports | Daily summary, tests done, time taken, rejected samples, critical results, still pending, staff activity, quality control, reagent use, money. By day, week, month, dates and section |
| Team and tasks | Tasks: Not assigned, Assigned, In progress, Done. Timetable: M, A, N, Off, Leave; the week is sent and someone else approves it. Technicians: today's shift and open tasks |
| Settings | Supervisor only. See the settings below |
| Notifications and My profile | The shared pages: alerts, own details, change PIN, ask for access |

## Printed sheets

Patient result report (A4, English or French, with signatures and a code to check it), sample labels, bench worklist, daily laboratory report, each of the ten reports, analyser results received, outside laboratory request, specimen dispatch list, outside laboratory result, and the stock request.

Built: Print on the result report panel prints the screen, not the hospital report form P04, which exists. "Register and print label" does not print the label. The dispatch list includes tests to send to other laboratories, and the send-out papers show part of an internal number instead of the patient's name.

## Who the laboratory depends on

| Gives to | Gets from |
|---|---|
| Doctor: released report, critical alert, returned request | Doctor: the request and its reason |
| Nurse: samples to collect, or to collect again | Nurse: collected and labelled samples |
| Cashier: tests to bill | Cashier: payment state |
| Stock office: requests, counts, write-offs | Stock office: goods |
| Maintenance: faults | Maintenance: machine back in service |
| Outside laboratory: samples | Outside laboratory: their report |
| Roster approver: the week | Roster approver: the published week |
| Patient: the result, when allowed | Administrator: analyzers and approved limits |

**Hand-offs with a receiver in the code**
- Doctor's request to the Samples page. By default it is accepted by itself and goes straight to "To collect".
- Samples to collect and collect again: the nurse's Samples page reads both.
- Ward sample sent: it appears under "To receive".
- Released report and new critical alert: a message goes to the doctor's inbox, if the message connection is configured. The Results inbox also reads both directly. It lists every validated order, so a doctor can see an entry before the laboratory releases it.
- Tests to bill: billing reads the ordered tests by itself, if charge capture is configured.
- Stock request: it goes into the hospital stock request system.

## Hand-offs that stop

| From the laboratory | Who should receive it | What happens now |
|---|---|---|
| Correction of a released report | Second person, then the doctor | The order stays VERIFIED, so it does not enter "To validate" and its panel shows the report again. The laboratory pages never issue the corrected report, so the doctor is not told |
| Value to validate | Second person | The panel does not show the value: it reads a field the service does not send. The same fault affects Release and the report |
| Critical call and acknowledgement | Doctor, through the laboratory | The standard laboratory profiles lack the right to record either. Before escalation, only the ordering doctor may acknowledge |
| Request returned to the doctor | Doctor | It is closed as Cancelled. No message is sent, the doctor's Orders page does not read cancelled orders, and the reason is never read back |
| Rejected sample | Doctor | No message. The doctor's Orders page only shows a new state |
| Patient called | Patient in the waiting room | Recorded only. No screen or message calls the patient |
| Outside result reviewed | Doctor and patient record | It stays on the Sent out tests page. No report is made, and the order stays open |
| Analyzer fault | Maintenance | It stays in the laboratory's machine log. No maintenance screen reads it |
| Analyser result accepted | Second person | It is already verified, so nobody else checks it |
| Task assigned | Supervisor following it | The page lists only the reader's own tasks |
| Price told for a send-out | Cashier | It stays on the send-out record |
| Payment state | Laboratory, from the cashier | The Accept panel says it is not shown |

## Settings an administrator must choose

- Orders accepted automatically: on by default. When on, the laboratory cannot use Return to doctor, because that works only on a Requested order.
- STAT time target, and stop patient results when a control fails.
- Time before a critical result escalates, and to which role. With no timer, nothing escalates by itself.
- Tests with their required result lines, reference ranges, critical limits and rejection reasons. Without a critical limit, no alert is made. Without a rejection reason, no sample can be rejected.
- Analyzers, outside laboratories, and the letterhead with its stamp and signature.
- Billing prices for each test, the laboratory department and shift types for the timetable, and the task rules for assigning work.
- Who holds the rights to order, collect, validate, release, correct and acknowledge.
- Drawn, but no setting found: who may validate and release; one-person laboratory with a recorded reason.

## Built differently, on purpose

- Identity and sample checks start empty; the drawing shows some already ticked. The collector and the receiver must type the specimen number from the label.
- The two second-person rules are always on. The drawing lets a supervisor change them; the database enforces them.
- The person who collected or entered sees "another person must do this" instead of the button.
- An order with a collected sample cannot be cancelled.
- Rejecting creates a new specimen number for the new collection.
- The doctor's own sign-off is recorded on the doctor's result page, once for each report version. The drawing puts the button on the laboratory report.
- A stock count, a delivery and a discard are recorded in the hospital stores, with no second stock kept in the laboratory.

## Not built yet

- The six-step panels exist, but these drawn parts do not: payment state, previous result, past call attempts, and the A4 preview with its language switch.
- Dashboard: the Enter Results, Validate Results and Print Report panels. Register Sample and Scan Barcode open lists instead of their forms. Requested and collected orders are missing from the queue.
- Menu: Analyser results and Sent out tests have pages, but the comparison list found no menu entry.
- Register sample for a patient who has no open visit.
- Analyser results: match to a sample, connection log, previous value, and the name of the person told about a critical value.
- Sent out tests: the scan of the outside report.
- Reagents: quantity on Receive delivery; the chosen item is not carried into the request.
- Reports: dates and section filters, money by section, reagent use by day. Days are counted in UTC, not hospital time.
- Team: the list of all laboratory tasks, and a task form made for laboratory work instead of nursing.
- Proposing to retire a test: it is retired at once, without a second person.
- Sending an analyzer fault to maintenance.
