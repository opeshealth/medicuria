# Nurse: how the work flows

**Source:** the working rules inside the approved drawing `docs/drawings/3-nurse.html` (lines 1980 to 3842), its screen list `3-nurse.INTEGRATION.md`, the comparison list of the drawing with the code, and the code in `D:/Medicuria`, all read on 20 December 2026. **Status:** the drawing decides. "Built" means the code was read, not tested. Nurse code was being changed the same day, so a line number may move.

## Who and why

One role, the nurse, in outpatients and on the ward. The job: triage people in the right order, take vital signs, carry out what the doctor ordered, collect samples, give medicines safely, look after inpatients bed by bed, and hand over at the end of the shift. A nurse does not admit, decide a discharge, confirm a death, or issue certificates, referrals and discharge summaries. Those belong to the doctor.

## The outpatient, from triage to the doctor

| Step | Who acts | What happens | Next state | Handed to |
|---|---|---|---|---|
| 1. Wait | Reception | The person appears with what they said at reception and the minutes waited | Awaiting triage | Triage queue |
| 2. Open | Nurse | Triage next patient, or Triage on a row | Triage form open | |
| 3. Ask | Nurse | How they arrived, complaint, since when, danger signs, allergies, pregnancy, weight, notes | same | |
| 4. Measure | Nurse | Temperature, blood pressure, pulse, breathing, oxygen, pain. Values outside the normal range show at once | same | |
| 5. Decide | Nurse | Priority Routine, Urgent or Emergency, and where to send | same | |
| 6. Sign | Nurse | Sign triage | Triaged, with priority, time and place | Doctor's queue |
| 7. Repeat | Nurse | Triage again, then Save new triage | Triaged, new values | Doctor (see the broken hand-offs) |

**Rules from the drawing**
- Complaint, danger signs, allergies, all six readings and the priority are required. Pregnancy is asked of women and girls from 12 to 55.
- A child under 13 must be weighed: doses depend on it. The normal ranges for children apply.
- A danger sign means Emergency. Abnormal readings cannot be Routine.
- The lower blood pressure must be below the upper one. Pain is 0 to 10. An impossible value is refused.

**Built:** the queue, the form, signing and the repeat triage. After signing, the screen says whether the patient is in the doctor's queue or held for payment or a triage check. The payment check comes from the hospital's rules.

## The doctor's order, from the order to the record

| Step | Who acts | What happens | Next state | Handed to |
|---|---|---|---|---|
| 1. Order | Doctor | An order for the nurse, a medicine, or a test | Due, or Requested for a sample | Nurse |
| 2. Carry out | Nurse | Mark done | Done, with time and name | Doctor |
| 3. Repeat | Nurse | Record round, for an hourly order | Stays open, each round is listed | Doctor |
| 4. Cannot do | Nurse | Reason: refused, absent, item not available, unsafe | Not done, doctor told | Doctor |
| 5. Medicine | Nurse | Give dose opens the medication round | see below | |
| 6. Sample | Nurse | Collect opens the sample form | see below | |

**Built:** an order the doctor gives to a named nurse arrives as a task. Done and Cannot do go back to the doctor's task list. Only tasks from a person whose job is doctor appear here; the others stay in Tasks.

## Samples

| From | Action | To | Handed to |
|---|---|---|---|
| Requested | Collect: name and date of birth match, tube labelled at the bedside, time | Pending, in Sent to laboratory | Laboratory |
| Haemolysed: collect again | Collect again | Pending | Laboratory |

Rules: nothing is sent before identity is confirmed and the tube is labelled. Print label gives the sticker; Print dispatch list goes with the tubes.
**Built:** the laboratory's To receive list shows the sent tubes, and a refused tube comes back to the nurse as Collect again.

## Medication round

| Dose state | What the nurse can do | Next state |
|---|---|---|
| Due or Overdue | Confirm identity, then Give | Given |
| Due or Overdue | Not given now: absent, fasting or in a procedure, with a time | Try again at that time (stays due) |
| Due or Overdue | Not given: refused, cannot swallow, readings unsafe, not available | Not given, doctor told |
| Allergy stop | Tell the doctor and hold | Not given, reason Allergy |
| Awaiting pharmacy | Ask pharmacy | Waits, time asked shown |
| Too soon | Ask the doctor | Waits, time asked shown |
| Given | Effect after 30 minutes: helped, no change, side effect | Effect checked |
| Given or Not given | Add a correction note | The first record is never changed |

**Rules from the drawing**
- Identity first: name and date of birth, or the wristband. Allergies must be recorded before any dose.
- Amount, batch and expiry are required. An expired pack is refused. A different amount needs a reason.
- A site for an injection, a pain score for a when-needed medicine, a reason for a late dose.
- A controlled medicine needs a second person with their own staff ID and PIN. Nobody witnesses their own dose.

**Built:** all of the states above. The server checks identity, allergy and dose before anything is recorded. "Try again at" stays on that screen only and is not saved.

## Vital signs and patients getting worse

| From | Action | To |
|---|---|---|
| Due or Overdue | Record, then Save readings | Done, with the readings and time |
| Done | Record again | Done, new readings |
| Readings outside the range | Saved and flagged | Getting worse: Doctor not told |
| Doctor not told | Tell doctor | Told, with time and name |

**Built:** Tell doctor sends an alert that the hospital's limits raised. It goes to the on-duty team and stands on the doctor's page. The screen shows when it was sent and whether the doctor took it.

## The inpatient, bed by bed

**Ward round.** Choose the bed, choose the check, fill the short form, Save to chart, then Next bed. Checks: vital signs, wound care, pain, fluids, drip line, oxygen, blood sugar, falls and bedsores, something else. "Add a check" needs a reason. A saved check leaves the due list. A worrying answer shows a red line with "Tell the doctor now". A warning score of 5 or more means act now.

| Bedside form | What is needed | Next state | Handed to |
|---|---|---|---|
| Admission assessment | Where from, moves, fall risk, skin, allergies, next of kin, name band | On the chart. A risk adds the falls and bedsores check | Ward team |
| Transfer | A doctor's order, a free bed, the receiving nurse, what they must know | In the new bed, old bed free | Receiving nurse |
| Discharge | A doctor's order, five ticks, bill (settled, sent to cashier, insurance), who takes the patient home | Gone, bed free | Cashier, bed list |
| Blood transfusion | A doctor's order, bag, group, expiry, agreement, readings, second person | Running, 15-minute check, then Finished or Stopped | Blood bank, doctor |
| Before theatre | A theatre order, six ticks, last food and drink | Ready for theatre | Theatre |
| Emergency record | Each event pressed as it happens, people present, outcome | Record closed | Doctor, chart |
| Correct an entry | Wrong patient, wrong value, entered twice, wrong time | Crossed out, stays on the chart | |

Rules: no order means no transfer, discharge or transfusion. A wrong blood group or an expired bag stops the transfusion. The transfusion cannot be called finished before the 15-minute check. A reaction must be recorded as a stop.

**Report a death to the doctor.** Patient, time found, what you saw and the colleague present, all required. The doctor on duty is called and the report is kept. Only a doctor confirms the death.

**Work without connection.** Entries wait on the device, marked "waiting to send", and go when the connection returns.

## Care plans and nursing documents

| Item | Flow |
|---|---|
| Care plan | Draft, To review by another nurse, Published, Closed. Send back returns it to Draft; Revise opens a new draft. Nobody approves their own plan |
| Nursing note, transfer note, discharge instructions | Draft, then Signed with the PIN. Amend makes a new draft and keeps the signed one |

Built: a new plan goes straight to the second nurse without a Send button, but its label stays Draft, not To review, until a later revision.

## Patients

Search by name or record number, open the record, or see the identity profile. The record has seven tabs: summary, vital signs, medicines, orders and samples, ward chart, care plan, documents. Emergency access needs a reason, a written explanation and the PIN; it is logged and it ends.

## Department work

| Page | Flow |
|---|---|
| Tasks given to me | Assigned, Accepted, Completed. Or Not done, with a reason |
| Tasks I gave | Assigned, then To verify, then Completed. Or Cancelled before it is accepted |
| Handover | Write for each patient: condition, situation, what to do. Send: Waiting. The next nurse Accepts, or Sends back with a reason. The writer may Withdraw. Not handed over until accepted |
| Incidents | Kind, when, where, harm, what happened, what was done. Open, then Closed. Severe harm or death alerts the head of department at once |
| Team and roster | On duty, week, all staff. Ask for a swap: date, shift, colleague, then waiting for the head of department |
| My workday | The day's work, each line opens its page. Ask for leave or a swap |
| Stock requests | In the drawing's shared department pages: draft, submit, approved, issued, received |
| Reports | Triage, medicines, ward, orders and samples. Print the shift report or export |
| Help | Five short guides, and a message to support |

## Printed sheets

Patient wristband, chart summary, triage sheet, vital signs chart, medication administration record, controlled medicines register, sample label, sample dispatch list, admission assessment, transfer note, discharge instructions, transfusion record, pre-theatre checklist, resuscitation record, fluid balance chart, wound care chart, care plan, ward round sheet, handover sheet, shift report. Twenty in all, with preview, paper, language, print and Excel export.
Built with real data: wristband, chart summary, vital signs chart, administration record, care plan, sample label, dispatch list, ward round sheet, handover sheet, shift report. The controlled register is built for controlled doses on the round. The others open as blank hospital templates.

## Who the nurse depends on

| Gives to | Gets from |
|---|---|
| Doctor: triaged people, alerts, orders done or not done | Doctor: orders, prescriptions, transfer and discharge decisions |
| Laboratory: labelled samples | Laboratory: samples to collect again |
| Next nurse: handover, tasks | Previous nurse: handover, tasks |
| Second nurse: care plans to approve, doses to witness | Pharmacy: medicines released |
| Blood bank: checks and reactions | Blood bank: the issued bag |
| Quality or director: incidents | Reception and cashier: arrivals, payment |

## Hand-offs that do not arrive (read in the code)

| Hand-off | What the code does |
|---|---|
| Death reported to the doctor on duty | The report is saved, but its message has no sender. No doctor screen lists the report |
| Dose not given, or held for allergy: doctor told | The dose record is saved. No message goes and no doctor list was found. The button still says it tells the doctor |
| Side effect after a dose: doctor told | Saved on the dose only |
| Worrying wound, drip line, falls or other entry | The screen says to call the doctor directly; nothing is sent |
| Reading outside the range that raised no alert | The screen says "Saved and flagged", but Tell doctor finds nothing to send |
| Cannot do, on a medicine order | Nothing is saved. The nurse is sent to the medication round |
| Triage again, send to another place | Saved on the triage record, read by nobody. The doctor's queue does not move |
| Swap asked of a colleague | The reviewer receives it. The colleague sees it, but has no Accept on the nurse page |
| Severe incident: head of department alerted now | Marked as urgent and listed for the director. No message is sent |

## Settings an administrator must choose

- Triage: priority labels, stations and consultation points; payment, first look, triage and signature before the doctor; whether a second clinician sets the priority (off by default).
- Ward: hours between rounds (4), observation limits, checks each diagnosis brings, which answers are worrying, bed cleaning before reuse.
- Alerts: the on-duty team, minutes before an open alert is sent again (15).
- Medicines: reasons, injection sites, which outcomes need an escalation, bedside witness PIN, age of a wristband scan.
- Tasks: kinds of task, reminder time (15 minutes), who may reopen a task.
- Laboratory orders accepted automatically (on). If off, a new order reaches the nurse only after the laboratory accepts it.
- Incidents: review time, and the harm that alerts at once. Work phone in the staff list (on).

## Built differently, on purpose

- Oxygen use and level of awareness are asked with vital signs. The warning score needs them.
- Emergencies stay at the top of the triage queue, above the longest wait.
- "Send to" lists the hospital's own consultation points, not fixed rooms.
- Collecting a sample also asks for the label to be read back. A mismatch is refused.
- Checking identity by hand asks for a reason and a second person.
- The second transfusion check is made by the second person signed in as themselves.
- Handover asks for background and assessment as well.
- A dose is never recorded without a connection.

## Not built yet

- Bedside forms: before theatre and the emergency record. Admission, transfer and discharge open the existing admission and bed screens, not the drawn forms.
- Correct an entry on the ward chart, and wound photos with consent.
- Ward chart entries for wound, drip line and falls are saved but cannot be read back after leaving the page.
- Work without connection: the button explains what is possible; it keeps nothing.
- Outpatients due vital signs in the Vital signs list.
- Nine of the drawn sheets filled with the patient's data.

## Not certain

- Whether a doctor's ward order reaches the ward round depends on the kinds of task the hospital has set up. No hospital setup was checked.
- Whether alerts reach the on-duty team on a given server depends on its message settings, which were not checked.
- Transfer and discharge: whether every drawn answer (receiving nurse, bill, who takes the patient home) is kept by the existing screens was not checked.
